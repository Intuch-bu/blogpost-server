import express from 'express';
import { pool } from '../utils/db.js';
import { authenticateUser } from '../middlewares/authenticateUser.js';

const categoryRouter = express.Router();

// GET /categories - Get all categories
categoryRouter.get('/', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM categories ORDER BY id ASC');
    return res.status(200).json({
      data: result.rows
    });
  } catch (error) {
    console.error('Database get categories error:', error);
    return res.status(500).json({
      message: 'Server could not read categories because database connection'
    });
  }
});

// POST /categories - Create a new category
categoryRouter.post('/', authenticateUser, async (req, res) => {
  const { name } = req.body;

  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({
      message: 'Category name is required'
    });
  }

  const trimmedName = name.trim();

  try {
    const checkDuplicate = await pool.query(
      'SELECT * FROM categories WHERE name ILIKE $1',
      [trimmedName]
    );

    if (checkDuplicate.rows.length > 0) {
      return res.status(400).json({
        message: 'Category already exists'
      });
    }

    const insertResult = await pool.query(
      'INSERT INTO categories (name) VALUES ($1) RETURNING *',
      [trimmedName]
    );

    return res.status(201).json({
      message: 'Category created successfully',
      data: insertResult.rows[0]
    });
  } catch (error) {
    console.error('Database create category error:', error);
    return res.status(500).json({
      message: 'Server could not create category because database connection'
    });
  }
});

// PUT /categories/:id - Update category by ID
categoryRouter.put('/:id', authenticateUser, async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;

  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({
      message: 'Category name is required'
    });
  }

  const trimmedName = name.trim();

  try {
    const checkDuplicate = await pool.query(
      'SELECT * FROM categories WHERE name ILIKE $1 AND id != $2',
      [trimmedName, id]
    );

    if (checkDuplicate.rows.length > 0) {
      return res.status(400).json({
        message: 'Category name already exists'
      });
    }

    const updateResult = await pool.query(
      'UPDATE categories SET name = $1 WHERE id = $2 RETURNING *',
      [trimmedName, id]
    );

    if (updateResult.rowCount === 0) {
      return res.status(404).json({
        message: 'Category not found'
      });
    }

    return res.status(200).json({
      message: 'Category updated successfully',
      data: updateResult.rows[0]
    });
  } catch (error) {
    console.error('Database update category error:', error);
    return res.status(500).json({
      message: 'Server could not update category because database connection'
    });
  }
});

// DELETE /categories/:id - Delete category by ID
categoryRouter.delete('/:id', authenticateUser, async (req, res) => {
  const { id } = req.params;

  try {
    const postsCountResult = await pool.query(
      'SELECT COUNT(*) FROM posts WHERE category_id = $1',
      [id]
    );
    const postCount = parseInt(postsCountResult.rows[0].count, 10);

    if (postCount > 0) {
      return res.status(400).json({
        message: 'Cannot delete category because it is being used by existing posts'
      });
    }

    const deleteResult = await pool.query('DELETE FROM categories WHERE id = $1', [id]);

    if (deleteResult.rowCount === 0) {
      return res.status(404).json({
        message: 'Category not found'
      });
    }

    return res.status(200).json({
      message: 'Category deleted successfully'
    });
  } catch (error) {
    console.error('Database delete category error:', error);
    return res.status(500).json({
      message: 'Server could not delete category because database connection'
    });
  }
});

export default categoryRouter;

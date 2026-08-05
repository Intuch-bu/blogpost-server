import express from 'express';
import { pool } from '../utils/db.js';
import { validatePostData } from '../middlewares/validatePostData.js';

const postRouter = express.Router();

// GET /posts - Get all blog posts with pagination, category filter & keyword search
postRouter.get('/', async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 6;
  const { category, keyword } = req.query;

  const offset = (page - 1) * limit;

  try {
    let whereClauses = [];
    let queryParams = [];
    let paramIndex = 1;

    if (category) {
      if (!isNaN(category)) {
        whereClauses.push(`category_id = $${paramIndex}`);
        queryParams.push(parseInt(category, 10));
      } else {
        whereClauses.push(`(category_id::text = $${paramIndex})`);
        queryParams.push(category);
      }
      paramIndex++;
    }

    if (keyword) {
      whereClauses.push(`(title ILIKE $${paramIndex} OR description ILIKE $${paramIndex} OR content ILIKE $${paramIndex})`);
      queryParams.push(`%${keyword}%`);
      paramIndex++;
    }

    const whereString = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Count total matching posts
    const countQuery = `SELECT COUNT(*) FROM posts ${whereString}`;
    const countResult = await pool.query(countQuery, queryParams);
    const totalPosts = parseInt(countResult.rows[0].count, 10);
    const totalPages = Math.ceil(totalPosts / limit) || 1;

    // Fetch posts for current page
    const postsQuery = `
      SELECT * FROM posts
      ${whereString}
      ORDER BY id DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;
    const postsParams = [...queryParams, limit, offset];
    const postsResult = await pool.query(postsQuery, postsParams);

    const nextPage = page < totalPages ? page + 1 : null;

    return res.status(200).json({
      totalPosts,
      totalPages,
      currentPage: page,
      limit,
      posts: postsResult.rows,
      nextPage
    });
  } catch (error) {
    console.error('Database get all posts error:', error);
    return res.status(500).json({
      message: 'Server could not read post because database connection'
    });
  }
});

// GET /posts/:postId - Get a single blog post by ID
postRouter.get('/:postId', async (req, res) => {
  const { postId } = req.params;

  try {
    const result = await pool.query('SELECT * FROM posts WHERE id = $1', [postId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'Server could not find a requested post'
      });
    }

    return res.status(200).json({
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Database get single post error:', error);
    return res.status(500).json({
      message: 'Server could not find a requested post'
    });
  }
});

// POST /posts - Create a new blog post
postRouter.post('/', validatePostData, async (req, res) => {
  const { title, image, category_id, description, content, status_id } = req.body;

  try {
    const query = `
      INSERT INTO posts (title, image, category_id, description, content, status_id)
      VALUES ($1, $2, $3, $4, $5, $6)
    `;
    const values = [title, image, category_id, description, content, status_id];
    await pool.query(query, values);

    return res.status(201).json({
      message: 'Created post successfully'
    });
  } catch (error) {
    console.error('Database create post error:', error);
    return res.status(500).json({
      message: 'Server could not create post because database connection'
    });
  }
});

// PUT /posts/:postId - Update an existing blog post by ID
postRouter.put('/:postId', validatePostData, async (req, res) => {
  const { postId } = req.params;
  const { title, image, category_id, description, content, status_id } = req.body;

  try {
    const query = `
      UPDATE posts
      SET title = $1, image = $2, category_id = $3, description = $4, content = $5, status_id = $6
      WHERE id = $7
    `;
    const values = [title, image, category_id, description, content, status_id, postId];
    const result = await pool.query(query, values);

    if (result.rowCount === 0) {
      return res.status(404).json({
        message: 'Server could not find a requested post to update'
      });
    }

    return res.status(200).json({
      message: 'Updated post successfully'
    });
  } catch (error) {
    console.error('Database update post error:', error);
    return res.status(500).json({
      message: 'Server could not find a requested post to update'
    });
  }
});

// DELETE /posts/:postId - Delete a blog post by ID
postRouter.delete('/:postId', async (req, res) => {
  const { postId } = req.params;

  try {
    const result = await pool.query('DELETE FROM posts WHERE id = $1', [postId]);

    if (result.rowCount === 0) {
      return res.status(404).json({
        message: 'Server could not find a requested post to delete'
      });
    }

    return res.status(200).json({
      message: 'Deleted post successfully'
    });
  } catch (error) {
    console.error('Database delete post error:', error);
    return res.status(500).json({
      message: 'Server could not delete post because database connection'
    });
  }
});

export default postRouter;

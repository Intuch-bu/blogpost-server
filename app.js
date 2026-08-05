import express from 'express';
import cors from 'cors';
import { pool } from './utils/db.js';
import { validatePostData } from './middlewares/validatePostData.js';

const app = express();
const PORT = process.env.PORT || 4000;

// Middleware for parsing JSON request bodies
app.use(express.json());

app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "http://localhost:3000",
      "https://blogpost-server-flax.vercel.app/",
    ],
  })
);

//Health
app.get("/health", (req, res) => {
  res.status(200).json({ message: "OK" });
});

// Root test route
app.get('/', (req, res) => {
  res.json({ message: 'Server is running successfully!' });
});

// GET /profiles endpoint
app.get('/profiles', (req, res) => {
  res.status(200).json({
    data: {
      name: 'john',
      age: 20
    }
  });
});

// GET /test-db endpoint - Query database time
app.get('/test-db', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.status(200).json({
      success: true,
      message: 'Database connected successfully',
      dbTime: result.rows[0].now
    });
  } catch (error) {
    console.error('Database connection error:', error);
    res.status(500).json({
      success: false,
      message: 'Database connection failed',
      error: error.message
    });
  }
});

// POST /test-db endpoint - Echo payload and verify database
app.post('/test-db', async (req, res) => {
  try {
    const payload = req.body;
    const result = await pool.query('SELECT NOW()');
    res.status(200).json({
      success: true,
      message: 'POST request to database successful',
      receivedData: payload,
      dbTime: result.rows[0].now
    });
  } catch (error) {
    console.error('Database POST query error:', error);
    res.status(500).json({
      success: false,
      message: 'Database query failed',
      error: error.message
    });
  }
});

// POST /posts endpoint - Create a new blog post
app.post('/posts', validatePostData, async (req, res) => {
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

// GET /posts/:postId endpoint - Get a single blog post by ID
app.get('/posts/:postId', async (req, res) => {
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

// PUT /posts/:postId endpoint - Update an existing blog post by ID
app.put('/posts/:postId', validatePostData, async (req, res) => {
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

// DELETE /posts/:postId endpoint - Delete a blog post by ID
app.delete('/posts/:postId', async (req, res) => {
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

// GET /posts endpoint - Get all blog posts with pagination, category filter & keyword search
app.get('/posts', async (req, res) => {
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

// Start server
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

export default app;

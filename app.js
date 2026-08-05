import express from 'express';
import cors from 'cors';
import { pool } from './utils/db.js';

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
app.post('/posts', async (req, res) => {
  const { title, image, category_id, description, content, status_id } = req.body;

  // Validation: Check if any required field is missing
  if (!title || !image || !category_id || !description || !content || !status_id) {
    return res.status(400).json({
      message: 'Server could not create post because there are missing data from client'
    });
  }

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

// Start server
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

export default app;

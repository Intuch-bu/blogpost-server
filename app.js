import express from 'express';
import cors from 'cors';
import { pool } from './utils/db.js';
import postRouter from './routes/postRouter.js';
import categoryRouter from './routes/categoryRouter.js';
import userRouter from './routes/userRouter.js';
import commentRouter from './routes/commentRouter.js';
import notificationRouter from './routes/notificationRouter.js';

const app = express();
const PORT = process.env.PORT || 4000;

// Middleware for parsing JSON and urlencoded request bodies
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

const allowedOrigins = [
  "https://intuchs-codex.vercel.app",
  "https://blogpost-server-flax.vercel.app",
];

if (process.env.NODE_ENV !== "production") {
  allowedOrigins.push("http://localhost:5173", "http://localhost:5174", "http://localhost:3000");
}

app.use(
  cors({
    origin: allowedOrigins,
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

// Mount routes
app.use('/users', userRouter);
app.use('/categories', categoryRouter);
app.use('/posts/:postId/comments', commentRouter);
app.use('/posts', postRouter);
app.use('/notifications', notificationRouter);

// Start server
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

export default app;

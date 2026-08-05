const express = require('express');

const app = express();
const PORT = process.env.PORT || 4000;

// Middleware for parsing JSON request bodies
app.use(express.json());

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

// Start server
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

module.exports = app;

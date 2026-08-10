import express from 'express';
import { pool } from '../utils/db.js';
import { authenticateUser } from '../middlewares/authenticateUser.js';
import { createCommentNotification } from '../utils/notificationHelper.js';

const commentRouter = express.Router({ mergeParams: true });

// GET /posts/:postId/comments - Get all comments for a post
commentRouter.get('/', async (req, res) => {
  const postId = parseInt(req.params.postId, 10);

  if (isNaN(postId)) {
    return res.status(400).json({ message: 'Invalid post ID' });
  }

  try {
    const query = `
      SELECT comments.id, comments.post_id, comments.user_id, comments.comment_text, comments.created_at,
             users.name, users.username, users.profile_pic
      FROM comments
      LEFT JOIN users ON comments.user_id = users.id
      WHERE comments.post_id = $1
      ORDER BY comments.created_at DESC
    `;
    const result = await pool.query(query, [postId]);

    return res.status(200).json({
      data: result.rows
    });
  } catch (error) {
    console.error('Database get comments error:', error);
    return res.status(500).json({
      message: 'Server could not read comments'
    });
  }
});

// POST /posts/:postId/comments - Create a new comment on a post
commentRouter.post('/', authenticateUser, async (req, res) => {
  const postId = parseInt(req.params.postId, 10);
  const { comment_text } = req.body;
  const userId = req.user.id;

  if (isNaN(postId)) {
    return res.status(400).json({ message: 'Invalid post ID' });
  }

  if (!comment_text || typeof comment_text !== 'string' || !comment_text.trim()) {
    return res.status(400).json({
      message: 'Comment text is required'
    });
  }

  try {
    const insertQuery = `
      INSERT INTO comments (post_id, user_id, comment_text)
      VALUES ($1, $2, $3)
      RETURNING *
    `;
    const insertResult = await pool.query(insertQuery, [postId, userId, comment_text.trim()]);
    const newComment = insertResult.rows[0];

    // Fetch author info to return complete comment object
    const userResult = await pool.query(
      'SELECT name, username, profile_pic FROM users WHERE id = $1',
      [userId]
    );
    const userInfo = userResult.rows[0] || {};
    const actorUser = {
      id: userId,
      name: userInfo.name || req.user.email.split('@')[0],
      username: userInfo.username || req.user.email.split('@')[0]
    };

    // Trigger notification asynchronously
    createCommentNotification(newComment, actorUser).catch((err) =>
      console.warn('Comment notification trigger failed:', err.message)
    );

    return res.status(201).json({
      message: 'Comment posted successfully',
      data: {
        ...newComment,
        name: userInfo.name || req.user.email.split('@')[0],
        username: userInfo.username || req.user.email.split('@')[0],
        profile_pic: userInfo.profile_pic || ''
      }
    });
  } catch (error) {
    console.error('Database create comment error:', error);
    return res.status(500).json({
      message: 'Server could not create comment'
    });
  }
});

export default commentRouter;

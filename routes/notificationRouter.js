import express from 'express';
import { pool } from '../utils/db.js';

const notificationRouter = express.Router();

function getRelativeTime(timestamp) {
  if (!timestamp) return 'Just now';
  const diffMs = Date.now() - new Date(timestamp).getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} ${diffMins === 1 ? 'minute' : 'minutes'} ago`;
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`;
  return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`;
}

// GET /notifications - Get recent activities as notifications
notificationRouter.get('/', async (req, res) => {
  try {
    // 1. Fetch recent comments
    const commentsQuery = `
      SELECT comments.id, comments.comment_text, comments.created_at,
             posts.title AS post_title, posts.id AS post_id,
             users.name AS user_name, users.profile_pic AS user_avatar
      FROM comments
      LEFT JOIN posts ON comments.post_id = posts.id
      LEFT JOIN users ON comments.user_id = users.id
      ORDER BY comments.created_at DESC
      LIMIT 10
    `;
    const commentsResult = await pool.query(commentsQuery);

    // 2. Format comment notifications
    const commentNotifications = commentsResult.rows.map((c) => ({
      id: `comment-${c.id}`,
      title: c.user_name || 'A user',
      message: `Commented on the article '${c.post_title || 'Untitled'}'`,
      time: getRelativeTime(c.created_at),
      avatar: c.user_avatar || '',
      timestamp: new Date(c.created_at).getTime()
    }));

    // 3. Fetch recent posts
    const postsQuery = `
      SELECT posts.id, posts.title, posts.date, posts.image
      FROM posts
      ORDER BY posts.id DESC
      LIMIT 5
    `;
    const postsResult = await pool.query(postsQuery);

    const postNotifications = postsResult.rows.map((p) => ({
      id: `post-${p.id}`,
      title: 'System',
      message: `Published a new article '${p.title || 'Untitled'}'`,
      time: getRelativeTime(p.date),
      avatar: p.image || '',
      timestamp: p.date ? new Date(p.date).getTime() : 0
    }));

    // Combine and sort by timestamp DESC
    const allNotifications = [...commentNotifications, ...postNotifications]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 10);

    return res.status(200).json({
      data: allNotifications
    });
  } catch (error) {
    console.error('Get notifications error:', error);
    return res.status(500).json({
      message: 'Server could not fetch notifications'
    });
  }
});

export default notificationRouter;

import express from 'express';
import { pool } from '../utils/db.js';
import { supabase } from '../utils/supabaseClient.js';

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

// GET /notifications - Get recent activities (likes included ONLY for admin users)
notificationRouter.get('/', async (req, res) => {
  let userId = null;
  let userRole = 'user';
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.replace('Bearer ', '').trim();
      const { data } = await supabase.auth.getUser(token);
      if (data?.user) {
        userId = data.user.id;
        const userRes = await pool.query('SELECT role FROM users WHERE id = $1', [userId]);
        if (userRes.rows.length > 0) {
          userRole = userRes.rows[0].role || 'user';
        } else {
          userRole = data.user.user_metadata?.role || 'user';
        }
      }
    } catch (err) {
      console.warn('Auth check error in notifications:', err.message);
    }
  }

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

    const commentNotifications = commentsResult.rows.map((c) => ({
      id: `comment-${c.id}`,
      type: 'comment',
      title: c.user_name || 'A user',
      message: `Commented on the article '${c.post_title || 'Untitled'}'`,
      time: getRelativeTime(c.created_at),
      avatar: c.user_avatar || '',
      postId: c.post_id,
      timestamp: c.created_at ? new Date(c.created_at).getTime() : Date.now()
    }));

    // 2. Fetch recent likes (ONLY for admin users)
    let likeNotifications = [];
    if (userRole === 'admin') {
      try {
        const likesQuery = `
          SELECT likes.id, likes.post_id,
                 posts.title AS post_title,
                 users.name AS user_name, users.profile_pic AS user_avatar
          FROM likes
          LEFT JOIN posts ON likes.post_id = posts.id
          LEFT JOIN users ON likes.user_id = users.id
          ORDER BY likes.id DESC
          LIMIT 10
        `;
        const likesResult = await pool.query(likesQuery);
        likeNotifications = likesResult.rows.map((l) => ({
          id: `like-${l.id}`,
          type: 'like',
          title: l.user_name || 'A user',
          message: `Liked the article '${l.post_title || 'Untitled'}'`,
          time: 'Recently',
          avatar: l.user_avatar || '',
          postId: l.post_id,
          timestamp: Date.now() - 10000
        }));
      } catch (err) {
        console.warn('Could not fetch likes notifications:', err.message);
      }
    }

    // 3. Fetch recent published posts
    const postsQuery = `
      SELECT posts.id, posts.title, posts.date, posts.image
      FROM posts
      WHERE posts.status_id = 1
      ORDER BY posts.id DESC
      LIMIT 5
    `;
    const postsResult = await pool.query(postsQuery);

    const postNotifications = postsResult.rows.map((p) => ({
      id: `post-${p.id}`,
      type: 'post',
      title: 'System',
      message: `Published a new article '${p.title || 'Untitled'}'`,
      time: getRelativeTime(p.date),
      avatar: p.image || '',
      postId: p.id,
      timestamp: p.date ? new Date(p.date).getTime() : Date.now()
    }));

    // Combine and sort by timestamp DESC
    const allNotifications = [...commentNotifications, ...likeNotifications, ...postNotifications]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 15);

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

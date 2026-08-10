import express from 'express';
import { pool } from '../utils/db.js';
import { authenticateUser } from '../middlewares/authenticateUser.js';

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

// GET /notifications - Get notifications for authenticated user (or recent fallback)
notificationRouter.get('/', async (req, res) => {
  // Check optional auth header if provided
  let userId = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const { supabaseAdmin } = await import('../utils/supabaseClient.js');
      const token = authHeader.split(' ')[1];
      const { data } = await supabaseAdmin.auth.getUser(token);
      if (data?.user) {
        userId = data.user.id;
      }
    } catch (err) {
      console.warn('Optional auth check error in notifications:', err.message);
    }
  }

  try {
    if (userId) {
      const dbNotificationsQuery = `
        SELECT notifications.id, notifications.type, notifications.title, notifications.message,
               notifications.post_id AS "postId", notifications.is_read, notifications.created_at,
               users.profile_pic AS actor_avatar
        FROM notifications
        LEFT JOIN users ON notifications.actor_id = users.id
        WHERE notifications.user_id = $1
        ORDER BY notifications.created_at DESC
        LIMIT 20
      `;
      const dbResult = await pool.query(dbNotificationsQuery, [userId]);

      const formattedNotifications = dbResult.rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        message: n.message,
        time: getRelativeTime(n.created_at),
        avatar: n.actor_avatar || '',
        postId: n.postId,
        isRead: n.is_read,
        timestamp: new Date(n.created_at).getTime()
      }));

      const unreadCount = formattedNotifications.filter((n) => !n.isRead).length;

      return res.status(200).json({
        data: formattedNotifications,
        unreadCount
      });
    }

    // Fallback: Recent global activities if not logged in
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
      isRead: false,
      timestamp: p.date ? new Date(p.date).getTime() : Date.now()
    }));

    return res.status(200).json({
      data: postNotifications,
      unreadCount: postNotifications.length
    });
  } catch (error) {
    console.error('Get notifications error:', error);
    return res.status(500).json({
      message: 'Server could not fetch notifications'
    });
  }
});

// PATCH /notifications/:id/read - Mark single notification as read
notificationRouter.patch('/:id/read', authenticateUser, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  try {
    await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
      [id, userId]
    );

    return res.status(200).json({
      message: 'Notification marked as read'
    });
  } catch (error) {
    console.error('Mark notification as read error:', error);
    return res.status(500).json({
      message: 'Failed to update notification status'
    });
  }
});

// PATCH /notifications/read-all - Mark all notifications as read for current user
notificationRouter.patch('/read-all', authenticateUser, async (req, res) => {
  const userId = req.user.id;

  try {
    await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE user_id = $1',
      [userId]
    );

    return res.status(200).json({
      message: 'All notifications marked as read'
    });
  } catch (error) {
    console.error('Mark all notifications as read error:', error);
    return res.status(500).json({
      message: 'Failed to update notifications status'
    });
  }
});

export default notificationRouter;

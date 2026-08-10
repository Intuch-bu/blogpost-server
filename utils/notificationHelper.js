import { pool } from './db.js';

export async function createPostPublishedNotification(post) {
  try {
    const usersResult = await pool.query('SELECT id FROM users');
    const users = usersResult.rows;

    const title = 'System';
    const message = `Published a new article '${post.title || 'Untitled'}'`;
    const postId = post.id;

    for (const u of users) {
      await pool.query(
        `INSERT INTO notifications (user_id, type, title, message, post_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [u.id, 'post', title, message, postId]
      );
    }
  } catch (err) {
    console.error('Failed to trigger post notifications:', err.message);
  }
}

export async function createCommentNotification(comment, actorUser) {
  try {
    const postId = comment.post_id;
    const actorId = actorUser.id;
    const actorName = actorUser.name || actorUser.username || 'A user';

    // Get post details
    const postRes = await pool.query('SELECT title, user_id FROM posts WHERE id = $1', [postId]);
    if (postRes.rows.length === 0) return;

    const post = postRes.rows[0];
    const postTitle = post.title || 'Untitled';
    const postAuthorId = post.user_id;

    // Find previous commenters on this post
    const commentersRes = await pool.query(
      'SELECT DISTINCT user_id FROM comments WHERE post_id = $1',
      [postId]
    );

    const recipientIds = new Set();
    if (postAuthorId && String(postAuthorId) !== String(actorId)) {
      recipientIds.add(String(postAuthorId));
    }

    for (const row of commentersRes.rows) {
      if (row.user_id && String(row.user_id) !== String(actorId)) {
        recipientIds.add(String(row.user_id));
      }
    }

    const title = actorName;
    const message = `Commented on the article '${postTitle}'`;

    for (const recipientId of recipientIds) {
      await pool.query(
        `INSERT INTO notifications (user_id, actor_id, type, title, message, post_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [recipientId, actorId, 'comment', title, message, postId]
      );
    }
  } catch (err) {
    console.error('Failed to trigger comment notification:', err.message);
  }
}

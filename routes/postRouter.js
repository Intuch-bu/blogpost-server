import express from 'express';
import multer from 'multer';
import { pool } from '../utils/db.js';
import { supabaseAdmin } from '../utils/supabaseClient.js';
import { validatePostData } from '../middlewares/validatePostData.js';
import { authenticateUser } from '../middlewares/authenticateUser.js';
import { createPostPublishedNotification } from '../utils/notificationHelper.js';

const postRouter = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

// POST /posts/upload - Upload post thumbnail image to Supabase Storage
postRouter.post('/upload', authenticateUser, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No image file uploaded' });
  }

  const userId = req.user.id;
  const file = req.file;
  const fileExt = file.originalname.split('.').pop() || 'jpg';
  const fileName = `post-${userId}-${Date.now()}.${fileExt}`;
  const filePath = `thumbnails/${fileName}`;

  try {
    try {
      await supabaseAdmin.storage.createBucket('posts', { public: true });
    } catch {
      // Bucket might already exist
    }

    const { error: uploadError } = await supabaseAdmin.storage
      .from('posts')
      .upload(filePath, file.buffer, {
        contentType: file.mimetype,
        upsert: true
      });

    if (uploadError) {
      console.error('Supabase Admin Storage upload error:', uploadError);
      return res.status(500).json({
        message: uploadError.message || 'Failed to upload image to Supabase Storage'
      });
    }

    const { data: publicUrlData } = supabaseAdmin.storage
      .from('posts')
      .getPublicUrl(filePath);

    return res.status(200).json({
      message: 'Uploaded post image successfully',
      publicUrl: publicUrlData?.publicUrl
    });
  } catch (error) {
    console.error('Upload post image endpoint error:', error);
    return res.status(500).json({
      message: 'Server error during post image upload'
    });
  }
});

// Migration: Ensure user_id column exists on posts table
(async () => {
  try {
    await pool.query('ALTER TABLE posts ADD COLUMN IF NOT EXISTS user_id TEXT;');
  } catch (err) {
    console.warn('Posts user_id column migration:', err.message);
  }
})();

async function getAdminAuthor() {
  try {
    const res = await pool.query(
      "SELECT name, username, profile_pic FROM users ORDER BY id ASC LIMIT 1"
    );
    if (res.rows.length > 0) {
      return {
        author_name: res.rows[0].name || res.rows[0].username || 'intuch.bu',
        author_avatar: res.rows[0].profile_pic || ''
      };
    }
  } catch (err) {
    console.warn("Get admin author error:", err.message);
  }
  return { author_name: 'intuch.bu', author_avatar: '' };
}

async function resolvePostAuthor(userId, fallbackAdmin) {
  if (!userId) return fallbackAdmin;
  try {
    const res = await pool.query(
      "SELECT name, username, profile_pic FROM users WHERE id::text = $1 LIMIT 1",
      [String(userId)]
    );
    if (res.rows.length > 0) {
      return {
        author_name: res.rows[0].name || res.rows[0].username || fallbackAdmin.author_name,
        author_avatar: res.rows[0].profile_pic || fallbackAdmin.author_avatar
      };
    }
  } catch (err) {
    console.warn("Resolve post author error:", err.message);
  }
  return fallbackAdmin;
}

// GET /posts - Get all blog posts with pagination, category filter & keyword search
postRouter.get('/', async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 6;
  const { category, keyword, status, status_id } = req.query;

  const offset = (page - 1) * limit;

  try {
    let whereClauses = [];
    let queryParams = [];
    let paramIndex = 1;

    // Filter by status (default to published status_id = 1 unless status=all is specified)
    const targetStatus = status || status_id;
    if (targetStatus === 'all') {
      // Show all statuses (published and draft)
    } else if (targetStatus === 'draft' || String(targetStatus) === '2') {
      whereClauses.push(`posts.status_id = $${paramIndex}`);
      queryParams.push(2);
      paramIndex++;
    } else {
      // Default: Published posts only (status_id = 1)
      whereClauses.push(`posts.status_id = $${paramIndex}`);
      queryParams.push(1);
      paramIndex++;
    }

    if (category) {
      if (!isNaN(category)) {
        whereClauses.push(`posts.category_id = $${paramIndex}`);
        queryParams.push(parseInt(category, 10));
      } else {
        whereClauses.push(`categories.name ILIKE $${paramIndex}`);
        queryParams.push(`%${category}%`);
      }
      paramIndex++;
    }

    if (keyword) {
      whereClauses.push(`(posts.title ILIKE $${paramIndex} OR posts.description ILIKE $${paramIndex} OR posts.content ILIKE $${paramIndex})`);
      queryParams.push(`%${keyword}%`);
      paramIndex++;
    }

    const whereString = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Count total matching posts
    const countQuery = `
      SELECT COUNT(*)
      FROM posts
      LEFT JOIN categories ON posts.category_id = categories.id
      ${whereString}
    `;
    const countResult = await pool.query(countQuery, queryParams);
    const totalPosts = parseInt(countResult.rows[0].count, 10);
    const totalPages = Math.ceil(totalPosts / limit) || 1;

    // Fetch posts for current page with category name
    const postsQuery = `
      SELECT posts.*, categories.name AS category
      FROM posts
      LEFT JOIN categories ON posts.category_id = categories.id
      ${whereString}
      ORDER BY posts.id DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;
    const postsParams = [...queryParams, limit, offset];
    const postsResult = await pool.query(postsQuery, postsParams);

    const adminAuthor = await getAdminAuthor();

    const enrichedPosts = await Promise.all(
      postsResult.rows.map(async (post) => {
        const authorInfo = await resolvePostAuthor(post.user_id, adminAuthor);
        return {
          ...post,
          author_name: authorInfo.author_name,
          author_avatar: authorInfo.author_avatar,
          author: authorInfo.author_name
        };
      })
    );

    const nextPage = page < totalPages ? page + 1 : null;

    return res.status(200).json({
      totalPosts,
      totalPages,
      currentPage: page,
      limit,
      posts: enrichedPosts,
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
    const query = `
      SELECT posts.*, categories.name AS category
      FROM posts
      LEFT JOIN categories ON posts.category_id = categories.id
      WHERE posts.id = $1
    `;
    const result = await pool.query(query, [postId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'Server could not find a requested post'
      });
    }

    const post = result.rows[0];

    // Restrict access to draft posts unless status parameter is explicitly provided
    if (Number(post.status_id) !== 1) {
      const statusParam = req.query.status || req.query.status_id;
      if (statusParam !== 'all' && statusParam !== 'draft' && String(statusParam) !== '2') {
        return res.status(404).json({
          message: 'Server could not find a requested post'
        });
      }
    }

    const adminAuthor = await getAdminAuthor();
    const authorInfo = await resolvePostAuthor(post.user_id, adminAuthor);

    const postData = {
      ...post,
      author_name: authorInfo.author_name,
      author_avatar: authorInfo.author_avatar,
      author: authorInfo.author_name
    };

    return res.status(200).json({
      data: postData
    });
  } catch (error) {
    console.error('Database get single post error:', error);
    return res.status(500).json({
      message: 'Server could not find a requested post'
    });
  }
});

// GET /posts/:postId/like-status - Get like status for current user and total likes
postRouter.get('/:postId/like-status', async (req, res) => {
  const postId = parseInt(req.params.postId, 10);
  const authHeader = req.headers.authorization;

  if (isNaN(postId)) {
    return res.status(400).json({ message: 'Invalid post ID' });
  }

  try {
    const postResult = await pool.query('SELECT likes_count FROM posts WHERE id = $1', [postId]);
    if (postResult.rows.length === 0) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const likesCount = postResult.rows[0].likes_count || 0;
    let isLiked = false;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.replace('Bearer ', '');
      const { supabase } = await import('../utils/supabaseClient.js');
      const { data } = await supabase.auth.getUser(token);
      if (data?.user) {
        const checkLike = await pool.query(
          'SELECT id FROM likes WHERE post_id = $1 AND user_id = $2',
          [postId, data.user.id]
        );
        isLiked = checkLike.rows.length > 0;
      }
    }

    return res.status(200).json({
      likes_count: likesCount,
      isLiked
    });
  } catch (error) {
    console.error('Get like status error:', error);
    return res.status(500).json({ message: 'Server could not get like status' });
  }
});

// POST /posts/:postId/like - Toggle like on a post for authenticated user
postRouter.post('/:postId/like', authenticateUser, async (req, res) => {
  const postId = parseInt(req.params.postId, 10);
  const userId = req.user.id;

  if (isNaN(postId)) {
    return res.status(400).json({ message: 'Invalid post ID' });
  }

  try {
    const postCheck = await pool.query('SELECT likes_count FROM posts WHERE id = $1', [postId]);
    if (postCheck.rows.length === 0) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const checkLike = await pool.query(
      'SELECT id FROM likes WHERE post_id = $1 AND user_id = $2',
      [postId, userId]
    );

    let isLiked = false;
    let newLikesCount = 0;

    if (checkLike.rows.length > 0) {
      // Un-like
      await pool.query('DELETE FROM likes WHERE post_id = $1 AND user_id = $2', [postId, userId]);
      const updateResult = await pool.query(
        'UPDATE posts SET likes_count = GREATEST(COALESCE(likes_count, 1) - 1, 0) WHERE id = $1 RETURNING likes_count',
        [postId]
      );
      newLikesCount = updateResult.rows[0].likes_count;
      isLiked = false;
    } else {
      // Like
      await pool.query(
        'INSERT INTO likes (post_id, user_id) VALUES ($1, $2)',
        [postId, userId]
      );
      const updateResult = await pool.query(
        'UPDATE posts SET likes_count = COALESCE(likes_count, 0) + 1 WHERE id = $1 RETURNING likes_count',
        [postId]
      );
      newLikesCount = updateResult.rows[0].likes_count;
      isLiked = true;
    }

    return res.status(200).json({
      message: isLiked ? 'Liked post' : 'Unliked post',
      isLiked,
      likes_count: newLikesCount
    });
  } catch (error) {
    console.error('Toggle like error:', error);
    return res.status(500).json({ message: 'Server could not toggle like' });
  }
});

// Helper function to resolve or create category_id from category string or number
async function getOrCreateCategoryId(categoryInput) {
  if (typeof categoryInput === 'number' || (!isNaN(categoryInput) && typeof categoryInput !== 'boolean')) {
    return parseInt(categoryInput, 10);
  }

  const categoryName = String(categoryInput).trim();
  const selectQuery = 'SELECT id FROM categories WHERE name ILIKE $1';
  const selectResult = await pool.query(selectQuery, [categoryName]);
  if (selectResult.rows.length > 0) {
    return selectResult.rows[0].id;
  }

  const insertQuery = 'INSERT INTO categories (name) VALUES ($1) RETURNING id';
  const insertResult = await pool.query(insertQuery, [categoryName]);
  return insertResult.rows[0].id;
}

// POST /posts - Create a new blog post
postRouter.post('/', authenticateUser, validatePostData, async (req, res) => {
  const { title, image, category, category_id, description, content, status_id } = req.body;
  const categoryVal = category !== undefined ? category : category_id;
  const userId = req.user?.id || null;

  try {
    const finalCategoryId = await getOrCreateCategoryId(categoryVal);
    const query = `
      INSERT INTO posts (title, image, category_id, description, content, status_id, user_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, title
    `;
    const values = [title, image, finalCategoryId, description, content, status_id, userId];
    const insertResult = await pool.query(query, values);
    const newPost = insertResult.rows[0];

    if (Number(status_id) === 1 && newPost) {
      createPostPublishedNotification(newPost).catch((err) =>
        console.warn('Post notification trigger failed:', err.message)
      );
    }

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
postRouter.put('/:postId', authenticateUser, validatePostData, async (req, res) => {
  const { postId } = req.params;
  const { title, image, category, category_id, description, content, status_id } = req.body;
  const categoryVal = category !== undefined ? category : category_id;

  try {
    const finalCategoryId = await getOrCreateCategoryId(categoryVal);
    const query = `
      UPDATE posts
      SET title = $1, image = $2, category_id = $3, description = $4, content = $5, status_id = $6
      WHERE id = $7
    `;
    const values = [title, image, finalCategoryId, description, content, status_id, postId];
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
postRouter.delete('/:postId', authenticateUser, async (req, res) => {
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

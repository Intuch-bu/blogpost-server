import express from 'express';
import multer from 'multer';
import { pool } from '../utils/db.js';
import { supabaseAdmin } from '../utils/supabaseClient.js';
import { authenticateUser } from '../middlewares/authenticateUser.js';

const userRouter = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

// Run column migration for bio and bio_extra
(async () => {
  try {
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS bio_extra TEXT;');
  } catch (err) {
    console.warn('Bio column migration check:', err.message);
  }
})();

// GET /users/profile - Get authenticated user's profile (auto-create if not exists)
userRouter.get('/profile', authenticateUser, async (req, res) => {
  const userId = req.user.id;
  const userEmail = req.user.email;

  try {
    // Try to find existing user profile
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);

    if (result.rows.length > 0) {
      return res.status(200).json({
        data: result.rows[0]
      });
    }

    // Auto-create user profile from req.user
    const name = userEmail ? userEmail.split('@')[0] : 'User';
    const username = userEmail ? userEmail.split('@')[0] : `user_${userId.slice(0, 8)}`;
    const role = (req.user.role && req.user.role !== 'member') ? req.user.role : 'user';

    const insertResult = await pool.query(
      `INSERT INTO users (id, username, name, profile_pic, role, bio, bio_extra)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [userId, username, name, '', role, '', '']
    );

    return res.status(201).json({
      data: insertResult.rows[0]
    });
  } catch (error) {
    console.error('Get user profile error:', error);
    return res.status(500).json({
      message: 'Server could not fetch user profile'
    });
  }
});

// PUT /users/profile - Update authenticated user's profile
userRouter.put('/profile', authenticateUser, async (req, res) => {
  const userId = req.user.id;
  const { name, username, profile_pic, bio, bio_extra } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({
      message: 'Name is required'
    });
  }

  if (!username || !username.trim()) {
    return res.status(400).json({
      message: 'Username is required'
    });
  }

  try {
    // Check if username is taken by another user
    const duplicateCheck = await pool.query(
      'SELECT id FROM users WHERE username ILIKE $1 AND id != $2',
      [username.trim(), userId]
    );

    if (duplicateCheck.rows.length > 0) {
      return res.status(400).json({
        message: 'Username is already taken',
        field: 'username'
      });
    }

    const updateResult = await pool.query(
      `UPDATE users
       SET name = $1, username = $2, profile_pic = $3, bio = $4, bio_extra = $5
       WHERE id = $6
       RETURNING *`,
      [name.trim(), username.trim(), profile_pic || '', bio || '', bio_extra || '', userId]
    );

    if (updateResult.rowCount === 0) {
      return res.status(404).json({
        message: 'User profile not found'
      });
    }

    return res.status(200).json({
      message: 'Profile updated successfully',
      data: updateResult.rows[0]
    });
  } catch (error) {
    console.error('Update user profile error:', error);
    return res.status(500).json({
      message: 'Server could not update user profile'
    });
  }
});

// POST /users/profile-picture - Upload profile picture to Supabase Storage using Admin Key
userRouter.post('/profile-picture', authenticateUser, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No image file uploaded' });
  }

  const userId = req.user.id;
  const file = req.file;
  const fileExt = file.originalname.split('.').pop() || 'jpg';
  const fileName = `${userId}-${Date.now()}.${fileExt}`;
  const filePath = `avatars/${fileName}`;

  try {
    // 1. Ensure 'profiles' bucket exists
    try {
      await supabaseAdmin.storage.createBucket('profiles', { public: true });
    } catch {
      // Bucket might already exist
    }

    // 2. Upload file buffer to Supabase Storage bypassing RLS using Admin Key
    const { error: uploadError } = await supabaseAdmin.storage
      .from('profiles')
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

    // 3. Get Public URL
    const { data: publicUrlData } = supabaseAdmin.storage
      .from('profiles')
      .getPublicUrl(filePath);

    const publicUrl = publicUrlData?.publicUrl;

    return res.status(200).json({
      message: 'Uploaded profile picture successfully',
      publicUrl
    });
  } catch (error) {
    console.error('Upload profile picture endpoint error:', error);
    return res.status(500).json({
      message: 'Server error during profile picture upload'
    });
  }
});

export default userRouter;

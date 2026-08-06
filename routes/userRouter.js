import express from 'express';
import { pool } from '../utils/db.js';
import { supabase } from '../utils/supabaseClient.js';
import { authenticateUser } from '../middlewares/authenticateUser.js';

const userRouter = express.Router();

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

    // Auto-create user profile from Supabase Auth metadata
    const { data: authData } = await supabase.auth.admin.getUserById(userId);
    const metadata = authData?.user?.user_metadata || {};

    const name = metadata.name || userEmail.split('@')[0];
    const username = metadata.username || userEmail.split('@')[0];
    const role = metadata.role || 'member';

    const insertResult = await pool.query(
      `INSERT INTO users (id, username, name, profile_pic, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [userId, username, name, '', role]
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
  const { name, username, profile_pic } = req.body;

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
       SET name = $1, username = $2, profile_pic = $3
       WHERE id = $4
       RETURNING *`,
      [name.trim(), username.trim(), profile_pic || '', userId]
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

export default userRouter;

const express = require('express');
const router = express.Router();
const { supabase, supabaseAdmin } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');

// All user routes require authentication
router.use(authenticate);

// -----------------------------------------------
// GET /v1/users/me
// Returns the current user's profile from the DB.
// -----------------------------------------------
router.get('/me', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', req.user.id)
      .single();

    if (error) return next(error);

    res.status(200).json({ user: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// PATCH /v1/users/me
// Updates the user's name or avatar URL.
// -----------------------------------------------
router.patch('/me', async (req, res, next) => {
  try {
    const { full_name, avatar_url } = req.body;

    const { data, error } = await supabase
      .from('users')
      .update({ full_name, avatar_url })
      .eq('id', req.user.id)
      .select()
      .single();

    if (error) return next(error);

    res.status(200).json({ user: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// DELETE /v1/users/me
// Permanently deletes the user's account.
// Uses supabaseAdmin because deleting auth users
// requires the service role key.
// -----------------------------------------------
router.delete('/me', async (req, res, next) => {
  try {
    const { error } = await supabaseAdmin.auth.admin.deleteUser(req.user.id);

    if (error) return next(error);

    res.status(200).json({ message: 'Account deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');

// -----------------------------------------------
// POST /v1/auth/send-otp
// Public — no auth required
// Sends a one-time password to the user's email.
// -----------------------------------------------
router.post('/send-otp', async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required.' });
    }

    const { error } = await supabase.auth.signInWithOtp({ email });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.status(200).json({ message: 'OTP sent successfully. Check your email.' });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// POST /v1/auth/verify-otp
// Public — no auth required
// Verifies the OTP and returns JWT tokens.
// -----------------------------------------------
router.post('/verify-otp', async (req, res, next) => {
  try {
    const { email, token } = req.body;

    if (!email || !token) {
      return res.status(400).json({ error: 'Email and OTP token are required.' });
    }

    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: 'email',
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.status(200).json({
      user: data.user,
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// POST /v1/auth/refresh
// Public — sends the refresh_token, gets a new access_token
// -----------------------------------------------
router.post('/refresh', async (req, res, next) => {
  try {
    const { refresh_token } = req.body;

    if (!refresh_token) {
      return res.status(400).json({ error: 'Refresh token is required.' });
    }

    const { data, error } = await supabase.auth.refreshSession({ refresh_token });

    if (error) {
      return res.status(401).json({ error: error.message });
    }

    res.status(200).json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// POST /v1/auth/logout
// Protected — requires a valid token
// -----------------------------------------------
router.post('/logout', authenticate, async (req, res, next) => {
  try {
    const { error } = await supabase.auth.signOut();

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.status(200).json({ message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
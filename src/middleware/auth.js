const { supabase } = require('../config/supabase');

// -----------------------------------------------
// authenticate
// Protects routes that require a logged-in user.
// Usage: router.get('/me', authenticate, handler)
//
// How it works:
// 1. Reads the Authorization header: "Bearer <token>"
// 2. Sends the token to Supabase to verify it
// 3. If valid, attaches the user to req.user
// 4. If invalid, returns 401 Unauthorized
// -----------------------------------------------
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'No token provided. Please log in.',
      });
    }

    // Extract the token from "Bearer <token>"
    const token = authHeader.split(' ')[1];

    // Ask Supabase to verify the token and return the user
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({
        error: 'Invalid or expired token. Please log in again.',
      });
    }

    // Attach the verified user to the request object.
    // Any route handler after this can access req.user
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
};

// -----------------------------------------------
// adminOnly
// Must be used AFTER authenticate.
// Blocks access unless the user has role = 'admin'.
// Usage: router.get('/stats', authenticate, adminOnly, handler)
// -----------------------------------------------
const adminOnly = (req, res, next) => {
  if (req.user?.user_metadata?.role !== 'admin') {
    return res.status(403).json({
      error: 'Access denied. Admins only.',
    });
  }
  next();
};

module.exports = { authenticate, adminOnly };

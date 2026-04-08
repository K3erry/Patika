const { createClient } = require('@supabase/supabase-js');

// -----------------------------------------------
// Regular client
// Uses the anon key and respects Row Level Security (RLS).
// This is the client you use for most operations.
// -----------------------------------------------
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

// -----------------------------------------------
// Admin client
// Uses the service role key — bypasses RLS entirely.
// Only use this for trusted server-side operations
// like deleting a user account or seeding data.
// NEVER expose this key to the frontend.
// -----------------------------------------------
const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

module.exports = { supabase, supabaseAdmin };

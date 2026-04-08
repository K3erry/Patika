const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');

// -----------------------------------------------
// IMPORTANT: Route ordering matters in Express.
// /me must be defined BEFORE /:slug, otherwise
// Express treats "me" as a slug value and the
// wrong handler runs.
// -----------------------------------------------

// -----------------------------------------------
// GET /v1/businesses
// Public — discovery feed
// Supports filtering by category, city, and search.
// Example: GET /v1/businesses?city=Nairobi&category=<uuid>&page=1
// -----------------------------------------------
router.get('/', async (req, res, next) => {
  try {
    const { category, city, search, page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;

    let query = supabase
      .from('businesses')
      .select('id, name, slug, city, plan, categories(name, icon), photos(url, is_cover)')
      .eq('is_active', true)
      .range(offset, offset + Number(limit) - 1)
      .order('created_at', { ascending: false });

    // Apply optional filters
    if (category) query = query.eq('category_id', category);
    if (city)     query = query.ilike('city', `%${city}%`);
    if (search)   query = query.ilike('name', `%${search}%`);

    const { data, error } = await query;

    if (error) return next(error);

    res.status(200).json({ businesses: data, page: Number(page) });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// GET /v1/businesses/me
// Protected — returns the logged-in user's business
// NOTE: This route MUST come before /:slug
// -----------------------------------------------
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('businesses')
      .select('*, categories(name, icon), services(*), photos(*)')
      .eq('user_id', req.user.id)
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'You do not have a business profile yet.' });
    }

    res.status(200).json({ business: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// POST /v1/businesses
// Protected — create a new business profile
// -----------------------------------------------
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { name, slug, description, category_id, city, country, phone, whatsapp } = req.body;

    // Basic validation
    if (!name || !slug || !category_id) {
      return res.status(400).json({
        error: 'Name, slug, and category are required.',
      });
    }

    const { data, error } = await supabase
      .from('businesses')
      .insert({
        user_id: req.user.id,
        name,
        slug: slug.toLowerCase().trim(),
        description,
        category_id,
        city,
        country,
        phone,
        whatsapp,
        plan: 'free',
        is_active: true,
        is_verified: false,
      })
      .select()
      .single();

    if (error) {
      // Error code 23505 = unique constraint violation (slug already taken)
      if (error.code === '23505') {
        return res.status(409).json({ error: 'This slug is already taken. Please try another.' });
      }
      return next(error);
    }

    res.status(201).json({ business: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// PATCH /v1/businesses/me
// Protected — update own business profile
// Only allows updating specific safe fields.
// -----------------------------------------------
router.patch('/me', authenticate, async (req, res, next) => {
  try {
    // Whitelist of fields the user is allowed to update
    const allowedFields = ['name', 'description', 'city', 'country', 'phone', 'whatsapp', 'category_id'];
    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update.' });
    }

    const { data, error } = await supabase
      .from('businesses')
      .update(updates)
      .eq('user_id', req.user.id)
      .select()
      .single();

    if (error) return next(error);

    res.status(200).json({ business: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// DELETE /v1/businesses/me
// Protected — delete own business profile
// -----------------------------------------------
router.delete('/me', authenticate, async (req, res, next) => {
  try {
    const { error } = await supabase
      .from('businesses')
      .delete()
      .eq('user_id', req.user.id);

    if (error) return next(error);

    res.status(200).json({ message: 'Business profile deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// GET /v1/businesses/:slug
// Public — full business profile for the discovery card
// NOTE: This MUST be after all /me routes
// -----------------------------------------------
router.get('/:slug', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('businesses')
      .select('*, categories(name, icon), services(*), photos(*), reviews(*)')
      .eq('slug', req.params.slug)
      .eq('is_active', true)
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Business not found.' });
    }

    res.status(200).json({ business: data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

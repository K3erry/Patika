const express = require('express');
const router = express.Router({ mergeParams: true }); // mergeParams lets us access :slug from the parent router
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');

// -----------------------------------------------
// POST /v1/businesses/:slug/reviews
// Public — no account needed to leave a review.
// This removes friction and helps businesses
// collect more reviews early on.
// -----------------------------------------------
router.post('/', async (req, res, next) => {
  try {
    const { reviewer_name, rating, comment } = req.body;
    const { slug } = req.params;

    // Validation
    if (!reviewer_name || !rating) {
      return res.status(400).json({ error: 'Reviewer name and rating are required.' });
    }
    if (rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    }

    // First, look up the business id from the slug
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id')
      .eq('slug', slug)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'Business not found.' });
    }

    const { data, error } = await supabase
      .from('reviews')
      .insert({
        business_id: business.id,
        reviewer_name: reviewer_name.trim(),
        rating: Number(rating),
        comment: comment?.trim() || null,
      })
      .select()
      .single();

    if (error) return next(error);

    res.status(201).json({ review: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// GET /v1/businesses/:slug/reviews
// Public — lists all reviews for a business.
// Newest first. Paginated.
// -----------------------------------------------
router.get('/', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const { page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    // Get the business id from slug
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id')
      .eq('slug', slug)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'Business not found.' });
    }

    const { data, error, count } = await supabase
      .from('reviews')
      .select('*', { count: 'exact' })
      .eq('business_id', business.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + Number(limit) - 1);

    if (error) return next(error);

    res.status(200).json({
      reviews: data,
      total: count,
      page: Number(page),
    });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// DELETE /v1/businesses/me/reviews/:id
// Protected — business owner removes a review.
// Only the owner of the business can do this
// (e.g. to remove spam or abusive reviews).
// -----------------------------------------------
router.delete('/me/:id', authenticate, async (req, res, next) => {
  try {
    // Confirm the review belongs to the user's business
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id')
      .eq('user_id', req.user.id)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    const { error } = await supabase
      .from('reviews')
      .delete()
      .eq('id', req.params.id)
      .eq('business_id', business.id); // Safety: only delete if it belongs to this business

    if (error) return next(error);

    res.status(200).json({ message: 'Review removed successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

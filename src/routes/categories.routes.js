const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');

// -----------------------------------------------
// GET /v1/categories
// Public — returns all business categories.
// Used to populate the discovery feed filter
// and the business creation form.
// -----------------------------------------------
router.get('/', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('name');

    if (error) return next(error);

    res.status(200).json({ categories: data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

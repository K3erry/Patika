const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');

// -----------------------------------------------
// Boost pricing config
// Duration in days → price in USD
// Keep this in one place so it's easy to update.
// -----------------------------------------------
const BOOST_PRICING = {
  3:  3.00,
  7:  6.00,
  14: 10.00,
};

// -----------------------------------------------
// POST /v1/boosts
// Protected — initiates a boost for the user's business.
// Returns a payment link from Flutterwave.
// The boost is only activated AFTER the webhook
// confirms payment was successful.
//
// Body: { duration_days: 3 | 7 | 14, currency: "KES" | "NGN" | "USD" }
// -----------------------------------------------
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { duration_days, currency = 'USD' } = req.body;

    // Validate duration
    if (!BOOST_PRICING[duration_days]) {
      return res.status(400).json({
        error: `Invalid duration. Choose from: ${Object.keys(BOOST_PRICING).join(', ')} days.`,
      });
    }

    // Get the user's business
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id, name')
      .eq('user_id', req.user.id)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    const amount = BOOST_PRICING[duration_days];

    // Create a pending boost record in the DB.
    // Status stays "pending" until the payment webhook fires.
    const { data: boost, error: boostError } = await supabase
      .from('boosts')
      .insert({
        business_id: business.id,
        duration_days: Number(duration_days),
        amount_paid: amount,
        currency,
        status: 'pending',
      })
      .select()
      .single();

    if (boostError) return next(boostError);

    // -----------------------------------------------
    // Build a Flutterwave payment link.
    // In production, replace this with a real call to:
    // POST https://api.flutterwave.com/v3/payments
    //
    // For now we return the boost record + instructions
    // on how to complete the Flutterwave integration.
    // -----------------------------------------------
    const paymentLink = `https://checkout.flutterwave.com/v3/hosted/pay?amount=${amount}&currency=${currency}&tx_ref=${boost.id}&redirect_url=${process.env.CLIENT_URL}/boost/confirm`;

    res.status(201).json({
      boost,
      payment_link: paymentLink,
      message: 'Complete payment to activate your boost.',
    });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// GET /v1/boosts/me
// Protected — returns all boosts for the user's business.
// -----------------------------------------------
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id')
      .eq('user_id', req.user.id)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    const { data, error } = await supabase
      .from('boosts')
      .select('*')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false });

    if (error) return next(error);

    res.status(200).json({ boosts: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// GET /v1/boosts/:id
// Protected — single boost details
// -----------------------------------------------
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id')
      .eq('user_id', req.user.id)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    const { data, error } = await supabase
      .from('boosts')
      .select('*')
      .eq('id', req.params.id)
      .eq('business_id', business.id) // Safety: only see your own boosts
      .single();

    if (error || !data) {
      return res.status(404).json({ error: 'Boost not found.' });
    }

    res.status(200).json({ boost: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// POST /v1/boosts/webhook
// Public — called by Flutterwave / Paystack servers.
//
// HOW WEBHOOKS WORK:
// When a user pays, Flutterwave calls THIS endpoint
// with the payment details. We verify the signature,
// find the matching boost, and mark it as active.
//
// SECURITY: Always verify the webhook signature.
// Flutterwave sends a "verif-hash" header.
// Paystack sends an "x-paystack-signature" header.
// Never activate a boost without verifying these.
// -----------------------------------------------
router.post('/webhook', async (req, res, next) => {
  try {
    // -----------------------------------------------
    // Flutterwave signature verification
    // Set FLW_SECRET_HASH in your .env file to the
    // same value you put in your Flutterwave dashboard
    // under "Webhooks → Secret Hash"
    // -----------------------------------------------
    const flwSignature = req.headers['verif-hash'];
    if (flwSignature !== process.env.FLW_SECRET_HASH) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const { event, data } = req.body;

    // Only process successful charge events
    if (event !== 'charge.completed' || data.status !== 'successful') {
      return res.status(200).json({ received: true }); // Acknowledge but don't process
    }

    // The boost ID was stored as tx_ref when we created the payment link
    const boostId = data.tx_ref;

    // Fetch the pending boost
    const { data: boost, error: fetchError } = await supabase
      .from('boosts')
      .select('*')
      .eq('id', boostId)
      .eq('status', 'pending')
      .single();

    if (fetchError || !boost) {
      // Boost already processed or not found — safe to ignore
      return res.status(200).json({ received: true });
    }

    // Calculate boost start and end dates
    const startDate = new Date();
    const endDate   = new Date();
    endDate.setDate(endDate.getDate() + boost.duration_days);

    // Activate the boost
    await supabase
      .from('boosts')
      .update({
        status:       'active',
        payment_ref:  data.id.toString(),
        start_date:   startDate.toISOString(),
        end_date:     endDate.toISOString(),
      })
      .eq('id', boostId);

    // Acknowledge to Flutterwave — MUST respond with 200 quickly
    // or they will retry the webhook
    res.status(200).json({ received: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

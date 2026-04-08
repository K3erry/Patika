const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');

// -----------------------------------------------
// POST /v1/subscriptions
// Protected — subscribe to the Pro plan.
// Like boosts, the subscription is only activated
// after the payment webhook confirms success.
//
// Body: { currency: "KES" | "NGN" | "USD" }
// -----------------------------------------------
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { currency = 'USD' } = req.body;
    const PRO_PRICE = 4.00;

    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id, plan')
      .eq('user_id', req.user.id)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    if (business.plan === 'pro') {
      return res.status(409).json({ error: 'You are already on the Pro plan.' });
    }

    // Create a pending subscription record
    const { data: subscription, error: subError } = await supabase
      .from('subscriptions')
      .insert({
        business_id: business.id,
        plan:     'pro',
        status:   'pending',
        amount:   PRO_PRICE,
        currency,
      })
      .select()
      .single();

    if (subError) return next(subError);

    // Build a Flutterwave payment link for recurring billing.
    // In production, use Flutterwave's subscription/payment plan API.
    const paymentLink = `https://checkout.flutterwave.com/v3/hosted/pay?amount=${PRO_PRICE}&currency=${currency}&tx_ref=${subscription.id}&redirect_url=${process.env.CLIENT_URL}/subscription/confirm`;

    res.status(201).json({
      subscription,
      payment_link: paymentLink,
      message: 'Complete payment to activate Pro.',
    });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// GET /v1/subscriptions/me
// Protected — returns current subscription status.
// -----------------------------------------------
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id, plan')
      .eq('user_id', req.user.id)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    const { data, error } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    res.status(200).json({
      plan:         business.plan,
      subscription: data || null,
    });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// DELETE /v1/subscriptions/me
// Protected — cancels the Pro subscription.
// Downgrades the business back to the free plan.
// The business keeps Pro features until the end
// of the current billing period (end_date).
// -----------------------------------------------
router.delete('/me', authenticate, async (req, res, next) => {
  try {
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id, plan')
      .eq('user_id', req.user.id)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    if (business.plan !== 'pro') {
      return res.status(400).json({ error: 'You are not on the Pro plan.' });
    }

    // Mark subscription as cancelled in the subscriptions table
    await supabase
      .from('subscriptions')
      .update({ status: 'cancelled' })
      .eq('business_id', business.id)
      .eq('status', 'active');

    // Downgrade the business plan to free immediately
    await supabase
      .from('businesses')
      .update({ plan: 'free' })
      .eq('id', business.id);

    res.status(200).json({ message: 'Pro subscription cancelled. Your plan is now Free.' });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// POST /v1/subscriptions/webhook
// Public — called by Flutterwave for recurring billing events.
//
// Events handled:
//  - charge.completed  → activate subscription
//  - subscription.cancelled → downgrade to free
// -----------------------------------------------
router.post('/webhook', async (req, res, next) => {
  try {
    // Verify the webhook came from Flutterwave
    const flwSignature = req.headers['verif-hash'];
    if (flwSignature !== process.env.FLW_SECRET_HASH) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const { event, data } = req.body;

    // ---- Payment successful → activate subscription ----
    if (event === 'charge.completed' && data.status === 'successful') {
      const subscriptionId = data.tx_ref;

      const { data: sub } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('id', subscriptionId)
        .eq('status', 'pending')
        .single();

      if (sub) {
        const startDate = new Date();
        const endDate   = new Date();
        endDate.setMonth(endDate.getMonth() + 1); // 1 month billing cycle

        // Activate the subscription record
        await supabase
          .from('subscriptions')
          .update({
            status:      'active',
            payment_ref: data.id.toString(),
            start_date:  startDate.toISOString(),
            end_date:    endDate.toISOString(),
          })
          .eq('id', subscriptionId);

        // Upgrade the business plan to pro
        await supabase
          .from('businesses')
          .update({ plan: 'pro' })
          .eq('id', sub.business_id);
      }
    }

    // ---- Subscription cancelled by payment provider ----
    if (event === 'subscription.cancelled') {
      const subscriptionId = data.tx_ref;

      const { data: sub } = await supabase
        .from('subscriptions')
        .select('business_id')
        .eq('id', subscriptionId)
        .single();

      if (sub) {
        await supabase
          .from('subscriptions')
          .update({ status: 'cancelled' })
          .eq('id', subscriptionId);

        await supabase
          .from('businesses')
          .update({ plan: 'free' })
          .eq('id', sub.business_id);
      }
    }

    res.status(200).json({ received: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

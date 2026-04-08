const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');

// -----------------------------------------------
// POST /v1/ai/copy
// Protected — Pro plan only.
// Generates marketing copy for the business using
// Google Gemini API (free tier).
//
// Body: { type: "bio" | "service" | "post", context: "..." }
//
// Types:
//  - "bio"     → full business description (for profile)
//  - "service" → short pitch for a specific service
//  - "post"    → social media post / WhatsApp status
// -----------------------------------------------
router.post('/copy', authenticate, async (req, res, next) => {
  try {
    const { type = 'bio', context } = req.body;

    if (!context) {
      return res.status(400).json({
        error: 'Please provide context about your business or service.',
      });
    }

    // Fetch the business and check plan
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id, name, plan, city, categories(name)')
      .eq('user_id', req.user.id)
      .single();

    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    // Gate this feature to Pro users only
    if (business.plan !== 'pro') {
      return res.status(403).json({
        error: 'AI copy generation is a Pro feature. Upgrade to unlock it.',
      });
    }

    // -----------------------------------------------
    // Build the prompt based on the requested type.
    // The prompt is designed to produce African-market
    // relevant, warm, and professional copy.
    // -----------------------------------------------
    const prompts = {
      bio: `You are a marketing expert helping small African businesses grow online.
Write a compelling 2-3 sentence business bio for a business listing on a discovery app.

Business details:
- Name: ${business.name}
- Category: ${business.categories?.name || 'Small business'}
- City: ${business.city || 'Africa'}
- About: ${context}

Rules:
- Write in a warm, professional tone
- Highlight what makes this business trustworthy
- End with a clear call to action (e.g. "Contact us today")
- Keep it under 60 words
- Do NOT use generic filler phrases like "We are passionate about..."
- Return ONLY the bio text, nothing else`,

      service: `You are a marketing expert helping small African businesses grow online.
Write a short, compelling service description for a business listing.

Service details:
- Business: ${business.name} (${business.categories?.name || 'Small business'}) in ${business.city || 'Africa'}
- Service info: ${context}

Rules:
- 1-2 sentences maximum
- Mention the key benefit to the customer
- Use simple, clear language
- Return ONLY the service description, nothing else`,

      post: `You are a social media expert helping small African businesses grow online.
Write a short, engaging WhatsApp/social media post.

Business: ${business.name} (${business.categories?.name || 'Small business'}) in ${business.city || 'Africa'}
Topic: ${context}

Rules:
- 2-3 sentences max
- Conversational and friendly tone
- Include 1-2 relevant emojis
- End with a call to action
- Return ONLY the post text, nothing else`,
    };

    const prompt = prompts[type];

    if (!prompt) {
      return res.status(400).json({
        error: `Invalid type. Choose from: bio, service, post.`,
      });
    }

    // -----------------------------------------------
    // Call the Gemini API
    // Model: gemini-1.5-flash (free tier, very fast)
    //
    // To get your free API key:
    // 1. Go to https://aistudio.google.com/
    // 2. Click "Get API key"
    // 3. Add GEMINI_API_KEY to your .env file
    // -----------------------------------------------
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`;

    const geminiResponse = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature:     0.7,  // 0 = predictable, 1 = creative
          maxOutputTokens: 200,  // Keep responses short and fast
        },
      }),
    });

    if (!geminiResponse.ok) {
      const errBody = await geminiResponse.json();
      console.error('[Gemini API Error]', errBody);
      return res.status(502).json({
        error: 'AI service is temporarily unavailable. Please try again.',
      });
    }

    const geminiData = await geminiResponse.json();

    // Extract the text from Gemini's response structure
    const generatedText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!generatedText) {
      return res.status(502).json({ error: 'AI returned an empty response. Please try again.' });
    }

    res.status(200).json({
      type,
      copy: generatedText,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

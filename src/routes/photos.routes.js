const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');
const { authenticate } = require('../middleware/auth');

// All photo routes require authentication
router.use(authenticate);

// -----------------------------------------------
// Helper — get the current user's business
// Reused in every route below to make sure
// users can only manage their own photos.
// -----------------------------------------------
const getOwnBusiness = async (userId) => {
  const { data, error } = await supabase
    .from('businesses')
    .select('id')
    .eq('user_id', userId)
    .single();
  return { business: data, error };
};

// -----------------------------------------------
// POST /v1/businesses/me/photos
// Uploads a photo to Supabase Storage and saves
// the public URL to the photos table.
//
// IMPORTANT: This route expects the image as a
// base64 string in the request body — this is the
// easiest approach for React Native with Expo.
//
// Body: { image_base64: "...", mime_type: "image/jpeg" }
// -----------------------------------------------
router.post('/', async (req, res, next) => {
  try {
    const { image_base64, mime_type = 'image/jpeg' } = req.body;

    if (!image_base64) {
      return res.status(400).json({ error: 'image_base64 is required.' });
    }

    const { business, error: bizError } = await getOwnBusiness(req.user.id);
    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    // Check the 5-photo limit for free plan users
    const { count } = await supabase
      .from('photos')
      .select('*', { count: 'exact', head: true })
      .eq('business_id', business.id);

    // Get the business plan to enforce free limit
    const { data: bizData } = await supabase
      .from('businesses')
      .select('plan')
      .eq('id', business.id)
      .single();

    if (bizData?.plan === 'free' && count >= 5) {
      return res.status(403).json({
        error: 'Free plan is limited to 5 photos. Upgrade to Pro for unlimited photos.',
      });
    }

    // Convert base64 to a buffer for upload
    const buffer = Buffer.from(image_base64, 'base64');
    const fileName = `${business.id}/${Date.now()}.jpg`;

    // Upload to Supabase Storage bucket called "business-photos"
    const { error: uploadError } = await supabase.storage
      .from('business-photos')
      .upload(fileName, buffer, {
        contentType: mime_type,
        upsert: false,
      });

    if (uploadError) return next(uploadError);

    // Get the public URL for the uploaded file
    const { data: urlData } = supabase.storage
      .from('business-photos')
      .getPublicUrl(fileName);

    // Determine if this is the first photo — make it the cover automatically
    const isFirstPhoto = count === 0;

    // Save the photo record in the database
    const { data, error } = await supabase
      .from('photos')
      .insert({
        business_id: business.id,
        url: urlData.publicUrl,
        is_cover: isFirstPhoto,
        display_order: count + 1,
      })
      .select()
      .single();

    if (error) return next(error);

    res.status(201).json({ photo: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// GET /v1/businesses/me/photos
// Lists all photos for the logged-in user's business.
// Ordered by display_order.
// -----------------------------------------------
router.get('/', async (req, res, next) => {
  try {
    const { business, error: bizError } = await getOwnBusiness(req.user.id);
    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    const { data, error } = await supabase
      .from('photos')
      .select('*')
      .eq('business_id', business.id)
      .order('display_order');

    if (error) return next(error);

    res.status(200).json({ photos: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// PATCH /v1/businesses/me/photos/:id
// Sets a photo as the cover image.
// Steps:
//  1. Unset cover on all existing photos
//  2. Set cover on the requested photo
// -----------------------------------------------
router.patch('/:id', async (req, res, next) => {
  try {
    const { business, error: bizError } = await getOwnBusiness(req.user.id);
    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    // Step 1: Remove cover from all photos for this business
    await supabase
      .from('photos')
      .update({ is_cover: false })
      .eq('business_id', business.id);

    // Step 2: Set the requested photo as cover
    const { data, error } = await supabase
      .from('photos')
      .update({ is_cover: true })
      .eq('id', req.params.id)
      .eq('business_id', business.id) // Safety check: must belong to this business
      .select()
      .single();

    if (error) return next(error);

    res.status(200).json({ photo: data });
  } catch (err) {
    next(err);
  }
});

// -----------------------------------------------
// DELETE /v1/businesses/me/photos/:id
// Deletes a photo from both storage and the database.
// -----------------------------------------------
router.delete('/:id', async (req, res, next) => {
  try {
    const { business, error: bizError } = await getOwnBusiness(req.user.id);
    if (bizError || !business) {
      return res.status(404).json({ error: 'You do not have a business profile.' });
    }

    // Fetch the photo first so we can delete it from storage
    const { data: photo, error: fetchError } = await supabase
      .from('photos')
      .select('*')
      .eq('id', req.params.id)
      .eq('business_id', business.id)
      .single();

    if (fetchError || !photo) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    // Extract the storage path from the full public URL
    // URL format: https://<project>.supabase.co/storage/v1/object/public/business-photos/<path>
    const storagePath = photo.url.split('/business-photos/')[1];

    // Delete from Supabase Storage
    await supabase.storage.from('business-photos').remove([storagePath]);

    // Delete from the database
    const { error } = await supabase
      .from('photos')
      .delete()
      .eq('id', req.params.id);

    if (error) return next(error);

    res.status(200).json({ message: 'Photo deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const express = require('express');
const router = express.Router();

const authRoutes          = require('./auth.routes');
const usersRoutes         = require('./users.routes');
const businessesRoutes    = require('./businesses.routes');
const categoriesRoutes    = require('./categories.routes');
const reviewsRoutes       = require('./reviews.routes');
const photosRoutes        = require('./photos.routes');
const boostsRoutes        = require('./boosts.routes');
const subscriptionsRoutes = require('./subscriptions.routes');
const aiRoutes            = require('./ai.routes');

// Mount each module at its prefix
router.use('/auth',                      authRoutes);
router.use('/users',                     usersRoutes);
router.use('/businesses',                businessesRoutes);
router.use('/categories',                categoriesRoutes);
router.use('/businesses/me/photos',      photosRoutes);
router.use('/businesses',                reviewsRoutes);   // handles /:slug/reviews and /me/reviews/:id
router.use('/boosts',                    boostsRoutes);
router.use('/subscriptions',             subscriptionsRoutes);
router.use('/ai',                        aiRoutes);

module.exports = router;

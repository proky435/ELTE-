// routes/apiRoutes.js
const express = require('express');
const router = express.Router();

// Controller importok
const apiController = require('./apiController');
const mainController = require('../main/mainController');
const scheduleController = require('../schedule/scheduleController');
const galleryController = require('../gallery/galleryController');
const bookingAdminController = require('../bookings/bookingController');

// Middleware importok
const { uploadGalleryImageMiddleware, validateGalleryType, validateGalleryTypeOptional } = require('../../middleware/uploadMiddleware');
const { isLoggedIn, hasRole } = require('../../middleware/authMiddleware');
const { validateId, validateDateQuery, validateSearch, handleValidationErrors } = require('../../middleware/validationMiddleware');
const logger = require('../../config/logger');

// === PUBLIKUS API VÉGPONTOK ===
router.get('/facilities', apiController.getFacilitiesApi);
router.get('/sports-by-facility/:facilitySlug', mainController.getSportsByFacility);
router.get('/bookings', apiController.getBookings);
router.get('/public-schedule-table', validateDateQuery, apiController.getPublicScheduleTableData);
router.get('/resources', apiController.getResourcesApi);

// === BEJELENTKEZETT FELHASZNÁLÓI API VÉGPONTOK ===
router.post('/book', isLoggedIn, apiController.createBooking);
router.post('/booking/price-preview', isLoggedIn, apiController.getBookingPricePreview);
router.post('/bookings/:id/cancel', isLoggedIn, validateId, apiController.cancelBookingApi);
router.get('/bookings/:id', isLoggedIn, validateId, apiController.getBookingById);
router.get('/bookings/:id/details-for-user', isLoggedIn, validateId, apiController.getBookingDetailsForUserApi);
router.get('/bookings/:id/price', isLoggedIn, validateId, apiController.getBookingPrice);
router.post('/bookings/:id/pay', isLoggedIn, validateId, apiController.handleBookingPayment);

// === ADMIN SPECIFIKUS API VÉGPONTOK ===
router.delete('/bookings/:id', isLoggedIn, hasRole(['admin']), apiController.deleteBookingApi);
router.get('/admin/daily-schedule', hasRole(['admin']), scheduleController.getDailyScheduleData);
router.get('/admin/monthly-events', hasRole(['admin']), scheduleController.getMonthlyEventsData);

// JAVÍTÁS: A spread (...) szintaktika eltávolítva a stabilitás érdekében.
// Az Express képes kezelni a middleware tömböket.
router.get('/admin/custom-events', hasRole(['admin']), scheduleController.getCustomEvents);
router.post('/admin/custom-events', hasRole(['admin']), scheduleController.createCustomEvent);
router.put('/admin/custom-events/:id', hasRole(['admin']), scheduleController.updateCustomEvent);
router.delete('/admin/custom-events/:id', hasRole(['admin']), scheduleController.deleteCustomEvent);

router.post('/admin/gallery/delete/:id', hasRole(['admin']), validateId, galleryController.handleDeleteImage);

// JAVÍTÁS: A validációs middleware-eket egy tömbbe helyeztük a tisztább szintaktika érdekében.
router.post('/admin/bookings/:id/markaspaid', hasRole(['admin']), validateId, bookingAdminController.markBookingAsPaid);

// BIZTONSÁGOS GALÉRIA KÉPFELTÖLTÉS
router.post('/admin/gallery/upload', 
    hasRole(['admin', 'superadmin']),
    uploadGalleryImageMiddleware.single('galleryImage'),
    validateGalleryType,
    apiController.uploadGalleryImage
);

router.post('/admin/gallery/edit/:id',
    hasRole(['admin', 'superadmin']),
    validateId,
    uploadGalleryImageMiddleware.single('galleryImage'),
    validateGalleryTypeOptional,
    apiController.updateGalleryImage
);

// GENERAL IMAGE UPLOAD FOR MANAGER INTERFACE
router.post('/upload/image',
    isLoggedIn,
    hasRole(['admin', 'superadmin', 'facility_manager']),
    uploadGalleryImageMiddleware.single('image'),
    validateGalleryType,
    apiController.uploadGeneralImage
);

module.exports = router;

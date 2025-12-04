// routes/admin/bookingRoutes.js
const express = require('express');
const router = express.Router();

// Controller és middleware importok
const bookingController = require('./bookingController');
const { validateBooking, validateId, handleValidationErrors } = require('../../middleware/validationMiddleware');

// Az 'admin' szerepkör ellenőrzése a központi admin routerben (index.js) történik.

// GET /admin/bookings - Foglalások listázása (szűrőkkel)
router.get('/', bookingController.listBookings);

// GET /admin/bookings/new - Új foglalás űrlap
router.get('/new', bookingController.showNewBookingFormAdmin);

// POST /admin/bookings/new - Új foglalás létrehozása
router.post('/new', validateBooking, bookingController.createBookingAdmin);

// GET /admin/bookings/edit/:id - Foglalás szerkesztő űrlap
router.get('/edit/:id', validateId, bookingController.showEditBookingFormAdmin);

// POST /admin/bookings/edit/:id - Foglalás frissítése
router.post('/edit/:id', [...validateId, ...validateBooking], bookingController.updateBookingAdmin);

// POST /admin/bookings/cancel/:id - Foglalás lemondása
router.post('/cancel/:id', validateId, bookingController.cancelBooking);

// POST /admin/bookings/delete/:id - Foglalás végleges törlése
router.post('/delete/:id', validateId, bookingController.deleteBooking);

// GET /admin/bookings/details/:id - Foglalás részletező oldal
router.get('/details/:id', validateId, bookingController.showBookingDetails);

// POST /admin/bookings/:id/markaspaid - Foglalás fizetettnek jelölése
router.post('/:id/markaspaid', validateId, bookingController.markBookingAsPaid);

module.exports = router;

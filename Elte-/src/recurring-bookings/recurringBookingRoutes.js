// routes/admin/recurringBookingRoutes.js
const express = require('express');
const router = express.Router();
// A controller-re mutató útvonal javítása
const recurringBookingController = require('./recurringBookingController');

// Ahogy a komment is helyesen jelzi, a jogosultság-ellenőrzés (admin szerepkör)
// a központi admin routerben (index.js) van kezelve, így itt nincs teendőnk vele.

// GET /admin/recurring-bookings - Ismétlődő sorozatok listázása
router.get('/', recurringBookingController.listRecurringBookingSeries);

// GET /admin/recurring-bookings/add - Új sorozat létrehozásához szükséges űrlap
router.get('/add', recurringBookingController.showRecurringBookingForm);

// POST /admin/recurring-bookings/add - Új sorozat létrehozása
router.post('/add', recurringBookingController.createRecurringBookingSeries);

// GET /admin/recurring-bookings/edit/:id - Sorozat szerkesztéséhez szükséges űrlap
// A felesleges kettőspont eltávolítva az útvonal végéről
router.get('/edit/:id', recurringBookingController.showEditRecurringBookingForm);

// POST /admin/recurring-bookings/edit/:id - Sorozat adatainak frissítése
router.post('/edit/:id', recurringBookingController.updateRecurringBookingSeries);

// POST /admin/recurring-bookings/delete/:id - Teljes sorozat törlése
router.post('/delete/:id', recurringBookingController.deleteRecurringBookingSeries);

// POST /admin/recurring-bookings/generate-instances/:seriesId - Foglalási példányok generálása
router.post('/generate-instances/:seriesId', recurringBookingController.handleGenerateBookingInstances);


module.exports = router;

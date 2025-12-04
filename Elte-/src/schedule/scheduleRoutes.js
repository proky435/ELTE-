// routes/admin/scheduleRoutes.js

const express = require('express');
const router = express.Router();
// JAVÍTVA: A hivatkozás a helyi controller fájlra mutat.
const scheduleController = require('./scheduleController');

// Nincs szükség külön jogosultságkezelő importálására vagy használatára.
// Az index.js-ben a fő '/admin' útvonal már megköveteli az 'admin' szerepkört
// az összes itt definiált útvonalhoz.

// GET /admin/schedule - Napi menetrend oldal
router.get('/', scheduleController.showDailySchedule);

// GET /admin/schedule/monthly - Havi menetrend oldal
router.get('/monthly', scheduleController.showMonthlyScheduleAdminPage);


// --- Egyedi események kezelése (CRUD) ---

// GET /admin/schedule/manage-custom-events - Események listázása és űrlap
router.get('/manage-custom-events', scheduleController.listCustomEvents);

// POST /admin/schedule/manage-custom-events - Új esemény létrehozása
router.post('/manage-custom-events', scheduleController.createCustomEventAdmin);

// GET /admin/schedule/edit-custom-event/:id - Esemény szerkesztő űrlapja
router.get('/edit-custom-event/:id', scheduleController.showEditCustomEventForm);

// POST /admin/schedule/edit-custom-event/:id - Esemény frissítése
router.post('/edit-custom-event/:id', scheduleController.updateCustomEventAdmin);

// POST /admin/schedule/delete-custom-event/:id - Esemény törlése
router.post('/delete-custom-event/:id', scheduleController.deleteCustomEventAdmin);


module.exports = router;

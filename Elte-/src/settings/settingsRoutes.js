const express = require('express');
const router = express.Router();
const adminSettingsController = require('./adminSettingsController');
const globalRoleController = require('./globalRoleController');

// JAVÍTÁS: A teljes authMiddleware modul importálása a destrukturálás helyett
const authMiddleware = require('../../middleware/authMiddleware');

// JAVÍTÁS: Közvetlen hivatkozás a middleware-re a modulról.
// A hasRole egy "middleware factory", ami egy middleware függvényt ad vissza.
router.use(authMiddleware.hasRole(['admin']));

// GET /admin/settings
router.get('/', adminSettingsController.renderSettingsPage);

// POST útvonalak
router.post('/facility', adminSettingsController.updateFacilityFromSettings);
router.post('/booking-rules', adminSettingsController.updateBookingRules);
router.post('/notifications', adminSettingsController.updateNotifications);
router.post('/payment', adminSettingsController.updatePaymentSettings);
router.post('/system', adminSettingsController.updateSystemSettings);
router.post('/logging', adminSettingsController.updateLoggingSettings);
router.post('/credits', adminSettingsController.updateCreditSettings);

// Adminisztrátor kezelési útvonalak
router.post('/add-admin', adminSettingsController.addAdministrator);
router.post('/remove-admin', adminSettingsController.removeAdministrator);

// Globális szerepkör kezelési útvonalak
router.post('/add-global-role', globalRoleController.addGlobalRole);
router.post('/remove-global-role', globalRoleController.removeGlobalRole);

module.exports = router;

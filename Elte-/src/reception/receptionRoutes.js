// routes/receptionRoutes.js
const express = require('express');
const router = express.Router();
const receptionController = require('./receptionController');
const receptionCancelController = require('./receptionCancelController');
const { hasRole } = require('../../middleware/authMiddleware');
const { validateId } = require('../../middleware/validationMiddleware');

// Minden recepciós útvonalhoz legalább 'reception' vagy 'admin' jogosultság szükséges
router.use(hasRole(['receptionist', 'admin','superadmin']));

// GET /reception - Recepciós vezérlőpult
router.get('/', receptionController.showReceptionDashboard);

// --- ÚJ ÚTVONALAK ---

// GET /reception/schedule - Recepciós napi menetrend oldal
router.get('/schedule', receptionController.showSchedulePage);

// GET /reception/api/schedule - API végpont a menetrend adatok lekéréséhez
router.get('/api/schedule', receptionController.getScheduleData);

// POST /reception/api/check-in/:bookingId - API végpont a becsekkoláshoz
router.post('/api/check-in/:bookingId', receptionController.handleCheckIn);


// --- ÚJ TERMÉKKIADÓ ÚTVONALAK ---
router.get('/products', receptionController.showProductsPage);
router.get('/api/products', receptionController.getProductsApi);
router.post('/api/sell', receptionController.handleProductSale);


// --- ÚJ ÜZENŐFAL ÚTVONALAK ---
router.get('/wall', receptionController.showWallPage);
router.get('/api/messages', receptionController.getMessages);
router.post('/api/messages', receptionController.postMessage);

// --- ÚJ ÖSSZESÍTŐ ÚTVONALAK ---
router.get('/summary', receptionController.showSummaryPage);
router.get('/api/summary', receptionController.getSummaryData);

// --- ÚJ LELTÁROZÓ ÚTVONALAK ---
router.get('/inventory', receptionController.showInventoryPage);
router.post('/api/inventory', receptionController.handleInventoryUpdate);


router.get('/tabular-schedule',hasRole(['admin', 'receptionist','superadmin']), receptionController.showTabularSchedulePage);
router.get('/api/tabular-schedule',hasRole(['admin', 'receptionist','superadmin']), receptionController.getTabularScheduleData);

// === Napi napló és műszakkezelés ===
router.get('/daily-log', receptionController.showDailyLogPage);
router.get('/api/shifts', receptionController.getShifts);
router.post('/api/shift-handover', receptionController.createShiftHandover);
router.get('/api/daily-events', receptionController.getDailyEvents);
router.post('/api/daily-events', receptionController.createDailyEvent);
router.get('/api/log-entries', receptionController.getLogEntries);

// === Manager műszakfigyelés szinkronizálás ===
router.get('/shift-management', receptionController.showShiftManagementPage);
router.get('/api/staff-shifts', receptionController.getStaffShifts);

// === Igazolvány-ellenőrző recepciós// ID validációk kezelése
router.get('/id-validations', hasRole(['admin', 'receptionist','superadmin']), receptionController.listIdValidationsReception);
router.post('/id-validations/:id/approve', hasRole(['admin', 'receptionist','superadmin']), receptionController.approveIdValidationReception);
router.post('/id-validations/:id/reject', hasRole(['admin', 'receptionist','superadmin']), receptionController.rejectIdValidationReception);

// Foglalás lemondás
router.post('/api/bookings/:id/cancel', hasRole(['admin', 'receptionist','superadmin']), receptionCancelController.cancelBookingReception);

// Számla kezelés
const receptionInvoiceController = require('./receptionInvoiceController');

router.get('/invoices', validateId, hasRole(['receptionist', 'facility_manager', 'admin', 'superadmin']), receptionInvoiceController.showInvoiceList);
router.get('/invoices/create', validateId, hasRole(['receptionist', 'facility_manager', 'admin', 'superadmin']), receptionInvoiceController.showCreateInvoice);
router.post('/invoices/create', validateId, hasRole(['receptionist', 'facility_manager', 'admin', 'superadmin']), receptionInvoiceController.createInvoice);
router.get('/invoices/details/:id', validateId, hasRole(['receptionist', 'facility_manager', 'admin', 'superadmin']), receptionInvoiceController.showInvoiceDetails);

module.exports = router; 

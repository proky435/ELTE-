// routes/officeManagerRoutes.js
const express = require('express');
const router = express.Router();
const csrf = require('csurf');
const officeManagerController = require('./officeManagerController');
const invoiceEditController = require('./invoiceEditController');
const { hasRole } = require('../../middleware/authMiddleware');
const pool = require('../../config/db');

// CSRF védelem beállítása csak ehhez a routerhez
const csrfProtection = csrf({ cookie: true });

// A csrfProtection middleware-t csak a GET útvonalakra alkalmazzuk,
// mivel mindegyik ugyanazt a layout-ot és oldalsávot használja.
// Ez biztosítja, hogy a req.csrfToken() funkció mindenhol elérhető legyen.
router.use((req, res, next) => {
    if (req.method === 'GET') {
        csrfProtection(req, res, next);
    } else {
        next();
    }
});

// Minden irodavezetői útvonalhoz legalább 'manager' vagy 'admin' jogosultság szükséges
router.use(hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']));

// Vezérlőpult
router.get('/', officeManagerController.showDashboard);

// Erőforrások
router.get('/resources', officeManagerController.listMyResources);
router.get('/resources/add', officeManagerController.showMyResourceForm);
router.post('/resources/add', officeManagerController.upsertMyResource);
router.get('/resources/edit/:id', officeManagerController.showMyResourceForm);
router.post('/resources/edit/:id', officeManagerController.upsertMyResource);
router.post('/resources/delete/:id', officeManagerController.deleteMyResource);

// Árak
router.get('/prices', officeManagerController.listMyPrices);
router.get('/prices/add', officeManagerController.showMyPriceForm);
router.post('/prices/add', officeManagerController.upsertMyPrice);
router.get('/prices/edit/:id', officeManagerController.showMyPriceForm);
router.post('/prices/edit/:id', officeManagerController.upsertMyPrice);
router.post('/prices/delete/:id', officeManagerController.deleteMyPrice);

// --- ÚJ MENETREND ÚTVONALAK ---
router.get('/schedule', officeManagerController.showMySchedule);
router.get('/api/schedule', officeManagerController.getMyScheduleData);
router.get('/api/schedule/tabular', officeManagerController.getMyTabularSchedule);

// --- EGYEDI ESEMÉNYEK ÚTVONALAK ---
router.get('/custom-events', officeManagerController.showMyCustomEvents);
router.get('/api/custom-events', officeManagerController.getMyCustomEvents);
router.post('/api/custom-events', officeManagerController.createMyCustomEvent);
router.put('/api/custom-events/:id', officeManagerController.updateMyCustomEvent);
router.delete('/api/custom-events/:id', officeManagerController.deleteMyCustomEvent);

// --- CRM ÚTVONALAK ---
router.get('/crm', officeManagerController.showCRM);
router.get('/api/customers', officeManagerController.getCustomers);
router.get('/api/customers/:id', officeManagerController.getCustomerDetails);
router.post('/api/customers/:id/notes', officeManagerController.addCustomerNote);
router.put('/api/customers/:id', officeManagerController.updateCustomerProfile);

// --- SZEMÉLYZETI MENETREND ÚTVONALAK ---
router.get('/staff-schedule', officeManagerController.showStaffSchedule);
router.get('/api/staff-schedule', officeManagerController.getStaffSchedule);
router.post('/api/staff-schedule', officeManagerController.createStaffSchedule);
router.put('/api/staff-schedule/:id', officeManagerController.updateStaffSchedule);
router.delete('/api/staff-schedule/:id', officeManagerController.deleteStaffSchedule);

// --- MŰSZAK FIGYELÉS ÚTVONALAK ---
router.get('/shift-monitoring', officeManagerController.showShiftMonitoring);
router.get('/api/shift-monitoring', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.getShiftMonitoring);
router.get('/api/shifts/monitoring', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.getShiftMonitoring);
router.post('/api/shifts/:id/checkin', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.checkInShift);
router.post('/api/shifts/:id/checkout', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.checkOutShift);
router.post('/api/shifts/:id/replace', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.createShiftReplacement);
router.post('/api/shift-attendance/:scheduleId/check-in', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.checkInStaff);
router.post('/api/shift-attendance/:scheduleId/check-out', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.checkOutStaff);
router.post('/api/shift-replacements', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.createShiftReplacement);

// Munkatársak API
router.get('/api/staff-members', hasRole(['manager', 'facility_manager', 'Irodavezető', 'admin', 'superadmin']), officeManagerController.getStaffMembers);

// --- ÚJ SOROZATFOGLALÁS (BÉRLET) ÚTVONALAK ---
router.get('/recurring-bookings', officeManagerController.listMyRecurringBookings);
router.get('/recurring-bookings/add', officeManagerController.showMyRecurringBookingForm);
router.post('/recurring-bookings/add', officeManagerController.upsertMyRecurringBooking);
router.get('/recurring-bookings/edit/:id', officeManagerController.showMyRecurringBookingForm);
router.post('/recurring-bookings/edit/:id', officeManagerController.upsertMyRecurringBooking);
router.post('/recurring-bookings/delete/:id', officeManagerController.deleteMyRecurringBooking);

// ÚJ PÉNZÜGYI ÚTVONALAK
// =======================================================
router.get('/penzugyek', officeManagerController.showFinancialsPage);
router.get('/szamlak', officeManagerController.showInvoicesPage);
// =======================================================

// ÚJ SZÁMLA LÉTREHOZÁSA ÚTVONALAK
// =======================================================
router.get('/szamlak/add', officeManagerController.showNewInvoiceForm);
router.post('/szamlak/add', officeManagerController.createInvoice);
// =======================================================

router.get('/szamlak/edit/:id', invoiceEditController.showEditInvoiceForm);
router.post('/szamlak/edit/:id', invoiceEditController.updateInvoice);
router.get('/szamlak/:id', officeManagerController.showInvoiceDetails);

// ÚJ PDF LETÖLTÉS ÚTVONAL
// =======================================================
router.get('/szamlak/:id/pdf', officeManagerController.downloadInvoicePDF);
// =======================================================

// ÚJ FOGLALÁSOK KEZELÉSE ÚTVONALAK
// =======================================================
router.get('/bookings', officeManagerController.listMyBookings);
router.get('/bookings/details/:id', officeManagerController.showMyBookingDetails);
router.post('/bookings/cancel/:id', officeManagerController.cancelMyBooking);
router.post('/bookings/delete/:id', officeManagerController.deleteMyBooking);
// =======================================================

// ÚJ HÍREK KEZELÉSE ÚTVONALAK
// =======================================================
router.get('/news', officeManagerController.listMyNews);
router.get('/news/add', officeManagerController.showMyNewsForm);
router.post('/news/add', officeManagerController.upsertMyNews);
router.get('/news/edit/:id', officeManagerController.showMyNewsForm);
router.post('/news/edit/:id', officeManagerController.upsertMyNews);
router.post('/news/delete/:id', officeManagerController.deleteMyNews);
// =======================================================

// ÚJ GALÉRIA KEZELÉSE ÚTVONALAK
// =======================================================
const { uploadGalleryImageMiddleware } = require('../../middleware/uploadMiddleware');

router.get('/gallery', officeManagerController.listMyGallery);
router.get('/gallery/add', officeManagerController.showMyGalleryForm);
router.post('/gallery/add', uploadGalleryImageMiddleware.single('galleryImage'), officeManagerController.upsertMyGallery);
router.get('/gallery/edit/:id', officeManagerController.showMyGalleryForm);
router.post('/gallery/edit/:id', uploadGalleryImageMiddleware.single('galleryImage'), officeManagerController.upsertMyGallery);
router.post('/gallery/delete/:id', officeManagerController.deleteMyGallery);
// =======================================================

module.exports = router;
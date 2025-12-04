// routes/admin/invoiceRoutes.js
const express = require('express');
const router = express.Router();

// Controller és middleware importok
const invoiceController = require('./invoiceController');
const { validateId, handleValidationErrors } = require('../../middleware/validationMiddleware');
const { param } = require('express-validator');
const { hasRole } = require('../../middleware/authMiddleware');

// GET /admin/invoices - Számlák listázása
router.get('/', invoiceController.listInvoices);

// POST /admin/invoices/generate/:bookingId - Automatikus számla generálás foglalásból
router.post('/generate/:bookingId', [
    param('bookingId').isInt({ min: 1 }).withMessage('Érvényes foglalás ID szükséges'),
    handleValidationErrors
], invoiceController.generateInvoiceFromBooking);

// GET /admin/invoices/details/:id - Számla részletek
router.get('/details/:id', validateId, invoiceController.showInvoiceDetails);

// GET /admin/invoices/download/:id - Számla PDF letöltés
router.get('/download/:id', validateId, invoiceController.downloadInvoicePdf);

// POST /admin/invoices/delete/:id - Számla törlése
router.post('/delete/:id', validateId, hasRole(['admin', 'superadmin']), invoiceController.deleteInvoice);

// Manuális számla létrehozása
router.get('/create', hasRole(['admin', 'superadmin', 'facility_manager']), invoiceController.showCreateInvoice);
router.post('/create', hasRole(['admin', 'superadmin', 'facility_manager']), invoiceController.createManualInvoice);

// Számla szerkesztése
router.get('/edit/:id', validateId, hasRole(['admin', 'superadmin', 'facility_manager']), invoiceController.showEditInvoice);
router.post('/edit/:id', validateId, hasRole(['admin', 'superadmin', 'facility_manager']), invoiceController.updateInvoice);

module.exports = router;

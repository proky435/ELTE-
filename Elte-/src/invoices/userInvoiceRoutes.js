// routes/userInvoiceRoutes.js
const express = require('express');
const router = express.Router();
const userInvoiceController = require('./userInvoiceController');
const { isLoggedIn } = require('../../middleware/authMiddleware');

// Middleware: minden route-hoz szükséges a bejelentkezés
router.use(isLoggedIn);

// Számla részletek megjelenítése
router.get('/details/:id', userInvoiceController.showUserInvoiceDetails);

// Számla PDF letöltés
router.get('/download/:id', userInvoiceController.downloadUserInvoicePdf);

module.exports = router;

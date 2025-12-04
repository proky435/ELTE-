// routes/admin/priceRoutes.js
const express = require('express');
const router = express.Router();
const priceController = require('./priceController');
const { hasRole } = require('../../middleware/authMiddleware');

// Árak listázása
router.get('/', hasRole(['admin', 'reception']), priceController.listPrices);

// JAVÍTÁS: Az útvonal már nem vár `:facilityId` paramétert.
// GET /admin/prices/add - Új ár hozzáadása űrlap
router.get('/add', hasRole(['admin']), priceController.showAddForm);

// POST /admin/prices/add - Új ár létrehozása
router.post('/add', hasRole(['admin']), priceController.addPrice);

// GET /admin/prices/edit/:id - Meglévő ár szerkesztése űrlap
router.get('/edit/:id', hasRole(['admin']), priceController.showEditForm);

// POST /admin/prices/edit/:id - Ár frissítése
router.post('/edit/:id', hasRole(['admin']), priceController.updatePrice);

// POST /admin/prices/delete/:id - Ár törlése
router.post('/delete/:id', hasRole(['admin']), priceController.deletePrice);

module.exports = router;

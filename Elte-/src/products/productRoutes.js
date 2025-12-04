// routes/admin/productRoutes.js
const express = require('express');
const router = express.Router();
const productController = require('./productController');
const { hasRole } = require('../../middleware/authMiddleware');

// Minden termékkezelési útvonal admin jogosultságot igényel
router.use(hasRole(['admin']));

// GET /admin/products - Termékek listázása
router.get('/', productController.listProducts);

// GET /admin/products/add - Új termék űrlap
router.get('/add', productController.showProductForm);

// POST /admin/products/add - Új termék mentése
router.post('/add', productController.upsertProduct);

// GET /admin/products/edit/:id - Termék szerkesztő űrlap
router.get('/edit/:id', productController.showProductForm);

// POST /admin/products/edit/:id - Termék frissítése
router.post('/edit/:id', productController.upsertProduct);

// POST /admin/products/delete/:id - Termék törlése
router.post('/delete/:id', productController.deleteProduct);

module.exports = router;

// routes/admin/resourceRoutes.js

const express = require('express');
const router = express.Router();
const resourceController = require('./resourceController');
const { hasRole } = require('../../middleware/authMiddleware');

// GET /admin/resources - Összes erőforrás listázása
router.get('/', hasRole(['admin', 'reception']), resourceController.listResources);

// JAVÍTÁS: Az :facilityId paraméter eltávolítva az útvonalból.
// GET /admin/resources/add - Új erőforrás űrlapja
router.get('/add', hasRole(['admin']), resourceController.showAddForm);

// POST /admin/resources/add - Új erőforrás létrehozása
router.post('/add', hasRole(['admin']), resourceController.addResource);

// GET /admin/resources/edit/:id - Meglévő erőforrás szerkesztésének űrlapja
router.get('/edit/:id', hasRole(['admin']), resourceController.showEditForm);

// POST /admin/resources/edit/:id - Erőforrás frissítése
router.post('/edit/:id', hasRole(['admin']), resourceController.updateResource);

// POST /admin/resources/delete/:id - Erőforrás törlése
router.post('/delete/:id', hasRole(['admin']), resourceController.deleteResource);

module.exports = router;

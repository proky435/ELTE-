// routes/admin/userRoutes.js
const express = require('express');
const router = express.Router();
const userController = require('./userController');
const { hasRole } = require('../../middleware/authMiddleware');
const { validateUser, validateId } = require('../../middleware/validationMiddleware');
const logger = require('../../config/logger');

// Note: hasRole(['admin']) is already applied at the admin router level

// GET /admin/users - Felhasználók listázása
router.get('/', userController.listUsers);

// GET /admin/users/add - Új felhasználó űrlapjának megjelenítése
router.get('/add', userController.showUserForm);

// POST /admin/users/add - Új felhasználó létrehozása
router.post('/add', validateUser, userController.upsertUser);

// GET /admin/users/edit/:id - Meglévő felhasználó szerkesztésének űrlapja
router.get('/edit/:id', validateId, userController.showUserForm);

// POST /admin/users/edit/:id - Felhasználó adatainak frissítése
router.post('/edit/:id', (req, res, next) => {
    logger.info('User edit route reached', { 
        userId: req.params.id, 
        method: req.method, 
        url: req.originalUrl,
        body: Object.keys(req.body)
    });
    next();
}, validateUser, userController.upsertUser);

// POST /admin/users/delete/:id - Felhasználó törlése
router.post('/delete/:id', validateId, userController.deleteUser);

// === Igazolvány-ellenőrző admin route-ok ===
router.get('/id-validations', hasRole(['admin', 'reception']), userController.listIdValidations);
router.post('/id-validations/:id/approve', hasRole(['admin', 'reception']), validateId, userController.approveIdValidation);
router.post('/id-validations/:id/reject', hasRole(['admin', 'reception']), validateId, userController.rejectIdValidation);

module.exports = router;

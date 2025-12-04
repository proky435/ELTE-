// src/credits/creditsRoutes.js
const express = require('express');
const router = express.Router();
const creditsController = require('./creditsController');
const { hasRole } = require('../../middleware/authMiddleware');

// Admin/Manager kredit kezelés útvonalak
router.get('/users/:userId/credits', hasRole(['admin', 'superadmin', 'manager', 'facility_manager']), creditsController.showUserCredits);
router.post('/users/:userId/credits/adjust', hasRole(['admin', 'superadmin']), creditsController.adjustUserCredit);

module.exports = router;

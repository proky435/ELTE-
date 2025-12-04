// src/protected/protectedRoutes.js

const express = require('express');
const router = express.Router();
const protectedController = require('./protectedController');
const { hasRole } = require('../../middleware/authMiddleware');

// Ez az útvonal csak admin és recepciós szerepkörrel érhető el.
router.get(
    '/id_cards/:filename', 
    hasRole(['admin', 'receptionist', 'superadmin']), 
    protectedController.serveIdCardImage
);

module.exports = router;

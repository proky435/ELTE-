// routes/admin/galleryRoutes.js
const express = require('express');
const router = express.Router();
const galleryController = require('./galleryController');
// JAVÍTÁS: Mindkét szükséges middleware importálása
const { uploadGalleryImageMiddleware, validateGalleryType, validateGalleryTypeOptional } = require('../../middleware/uploadMiddleware');
const { hasRole } = require('../../middleware/authMiddleware');

// Minden galéria útvonal admin jogosultságot igényel
router.use(hasRole(['admin', 'superadmin']));

// GET /admin/gallery - Képek listázása
router.get('/', galleryController.listImages);

// GET /admin/gallery/add - Kép feltöltő űrlap
router.get('/add', galleryController.showAddImageForm);

// POST /admin/gallery/add - Kép feltöltése
// JAVÍTÁS: A middleware lánc kiegészítve a biztonsági validátorral
router.post('/add', 
    uploadGalleryImageMiddleware.single('galleryImage'), // 1. Multer memóriába tölt
    validateGalleryType,                                 // 2. Biztonsági validálás
    galleryController.handleImageUpload                  // 3. Controller futtatása
);

// GET /admin/gallery/edit/:id - Kép szerkesztő űrlap
router.get('/edit/:id', galleryController.showEditImageForm);

// POST /admin/gallery/edit/:id - Kép adatainak frissítése
// JAVÍTÁS: A middleware lánc kiegészítve az opcionális validátorral (fájl nem kötelező)
router.post('/edit/:id', 
    uploadGalleryImageMiddleware.single('galleryImage'), 
    validateGalleryTypeOptional,
    galleryController.handleUpdateImage
);

// POST /admin/gallery/delete/:id - Kép törlése
router.post('/delete/:id', galleryController.handleDeleteImage);

module.exports = router;

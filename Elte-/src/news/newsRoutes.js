// routes/admin/newsRoutes.js
const express = require('express');
const router = express.Router();
// A controllerre mutató útvonal javítása a konzisztencia érdekében.
const newsController = require('./newsController');
const { uploadNewsImageMiddleware, validateNewsImageType, uploadNewsPdfMiddleware, validateNewsPdfType } = require('../../middleware/uploadMiddleware');

// Az itt található útvonalak már központilag védve vannak az index.js fájlban
// beállított admin router által, amely megköveteli az 'admin' szerepkört.
// Emiatt itt nincs szükség külön jogosultság-ellenőrzésre.

// GET /admin/news - Hírek listázása
router.get('/', newsController.listNews);

// GET /admin/news/add - Új hír hozzáadása űrlap
router.get('/add', newsController.showAddForm);

// POST /admin/news/add - Új hír létrehozása
router.post('/add', newsController.addNews);

// GET /admin/news/edit/:id - Meglévő hír szerkesztése űrlap
router.get('/edit/:id', newsController.showEditForm);

// POST /admin/news/edit/:id - Hír adatainak frissítése
router.post('/edit/:id', newsController.updateNews);

// POST /admin/news/delete/:id - Hír törlése
router.post('/delete/:id', newsController.deleteNews);

// POST /admin/news/upload-image - Kép feltöltése (biztonságos)
router.post('/upload-image', uploadNewsImageMiddleware.single('image'), validateNewsImageType, newsController.uploadImage);

// POST /admin/news/upload-pdf - PDF feltöltése (biztonságos)
router.post('/upload-pdf', uploadNewsPdfMiddleware.single('pdf'), validateNewsPdfType, newsController.uploadPdf);

module.exports = router;

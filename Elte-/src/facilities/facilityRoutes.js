// =======================================================
// Fájl: routes/admin/facilityRoutes.js (DIAGNOSZTIKAI)
// =======================================================
const express = require('express');
const router = express.Router();
const logger = require('../../config/logger');
const { uploadFacilityImageMiddleware, validateFacilityImageType, uploadFacilityHouseRulesPdfMiddleware, validateFacilityHouseRulesPdfType } = require('../../middleware/uploadMiddleware');

try {
    const facilityController = require('./facilityController');
    logger.info('[facilityRoutes] Betöltve. Elérhető kulcsok:', Object.keys(facilityController));
    router.get('/', facilityController.listFacilities);
    router.get('/add', facilityController.showAddForm);
    router.post('/add', facilityController.addFacility);
    router.get('/edit/:id', facilityController.showEditForm);
    router.post('/edit/:id', facilityController.updateFacility);
    router.post('/delete/:id', facilityController.deleteFacility);
    
    // Image upload endpoint
    router.post('/upload-facility-image', uploadFacilityImageMiddleware.single('image'), validateFacilityImageType, facilityController.uploadFacilityImage);
    
    // House rules PDF upload endpoint
    router.post('/upload-house-rules-pdf', uploadFacilityHouseRulesPdfMiddleware.single('pdf'), validateFacilityHouseRulesPdfType, facilityController.uploadHouseRulesPdf);
} catch (e) {
    logger.error('[facilityRoutes] KRITIKUS HIBA a router betöltésekor!', e);
    throw e;
}
module.exports = router;


// ... (a többi admin útvonalfájl ugyanilyen diagnosztikai sémával)
// A tömörség kedvéért a többit most nem másolom be, de a logika ugyanaz.
// Ha a szerver elindul az index.js-szel, akkor egyenként tudjuk majd visszakapcsolni őket.

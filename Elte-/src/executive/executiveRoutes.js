// Fájl: src/executive/executiveRoutes.js

const express = require('express');
const router = express.Router();
const executiveController = require('./executiveController');

// Az '/executive' útvonal gyökerét (/) kezeli,
// a jogosultságot az index.js-ben ellenőrizzük.
router.get('/', executiveController.showDashboard);

// Pénzügyi riportok útvonala
router.get('/financials', executiveController.showFinancialsReport);

// === ÚJ ÚTVONAL ===
router.get('/utilization', executiveController.showUtilizationReport);

// === ÚJ ÚTVONAL ===
router.get('/users', executiveController.showUserReports);

// === ÚJ ÚTVONAL ===
router.get('/peakhours', executiveController.showPeakHoursReport);

// === ÚJ ÚTVONAL ===
router.get('/recurring', executiveController.showRecurringBookingsReport);

// === ÚJ ÚTVONAL ===
router.get('/products', executiveController.showProductReports);



// === ÚJ ÚTVONAL ===
router.get('/reception-performance', executiveController.showReceptionistReport);

router.get('/audit-summary', executiveController.showAuditLogSummary);





module.exports = router;

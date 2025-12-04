// Új hely: src/dashboard/dashboardRoutes.js
// Korábban: routes/admin/dashboardRoutes.js

const express = require('express');
const router = express.Router();

// A hivatkozás a helyi controller fájlra mutat.
const dashboardController = require('./dashboardController');

// Az index.js-ben ez a router az '/admin' útvonal gyökeréhez van rendelve ('/').
// Tehát a GET /admin kérés ezt a függvényt fogja meghívni.
router.get('/', dashboardController.showDashboard);

// A settings és egyéb al-útvonalakat már a központi index.js kezeli,
// így itt nincs szükség a beágyazásukra.

module.exports = router;

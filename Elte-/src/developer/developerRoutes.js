/**
 * Developer Routes - Fejlesztői felület útvonalak
 */

const express = require('express');
const router = express.Router();
const developerController = require('./developerController');
const csrf = require('csurf');
const { hasRole } = require('../../middleware/authMiddleware');

// CSRF védelem
const csrfProtection = csrf({ cookie: false });

// Middleware minden route-hoz - csak superadmin szerepkörrel rendelkező felhasználók férhetnek hozzá
router.use(hasRole(['superadmin']));

// Dashboard
router.get('/', csrfProtection, developerController.showDashboard);
router.get('/dashboard', csrfProtection, developerController.showDashboard);

// API Tesztelő
router.get('/api-tester', csrfProtection, developerController.showApiTester);
router.post('/api/test', csrfProtection, developerController.testApiEndpoint);

// Konfigurációkezelő
router.get('/config', csrfProtection, developerController.showConfigManager);

// Log Nézegető
router.get('/logs', csrfProtection, developerController.showLogViewer);

// Ütemező
router.get('/scheduler', csrfProtection, developerController.showScheduler);

// Scheduler API endpoints
router.post('/api/scheduler/jobs', csrfProtection, developerController.createScheduledJob);
router.put('/api/scheduler/jobs/:id', csrfProtection, developerController.updateScheduledJob);
router.delete('/api/scheduler/jobs/:id', csrfProtection, developerController.deleteScheduledJob);
router.post('/api/scheduler/jobs/:id/run', csrfProtection, developerController.runScheduledJob);
router.post('/api/scheduler/jobs/:id/pause', csrfProtection, developerController.pauseScheduledJob);
router.post('/api/scheduler/jobs/:id/resume', csrfProtection, developerController.resumeScheduledJob);

// Log API endpoints
router.get('/api/logs', developerController.getLogEntries);
router.get('/api/logs/download', developerController.downloadLogFile);

// Config API endpoints
router.get('/api/config/env', developerController.getEnvironmentVariables);
router.get('/api/config/files', developerController.getConfigFiles);

// Server management API endpoints
router.post('/api/server/restart', csrfProtection, developerController.restartServer);
router.post('/api/cache/clear', csrfProtection, developerController.clearCache);

// Reports API endpoints
router.get('/api/reports', developerController.getReports);
router.get('/api/reports/:filename', developerController.downloadReport);

// Teljesítmény monitor
router.get('/performance', csrfProtection, developerController.showPerformance);
router.get('/api/performance/metrics', developerController.getPerformanceMetrics);
router.post('/api/database/optimize', csrfProtection, developerController.optimizeDatabase);

// Adatbázis böngésző
router.get('/database', csrfProtection, developerController.showDatabase);
router.get('/api/database/tables', developerController.getDatabaseTables);
router.get('/api/database/tables/:tableName/structure', developerController.getTableStructure);
router.post('/api/database/query', csrfProtection, developerController.executeQuery);

module.exports = router;

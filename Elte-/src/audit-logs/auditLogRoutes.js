const express = require('express');
const router = express.Router();
const auditLogController = require('./auditLogController');
const { isLoggedIn, hasRole } = require('../../middleware/authMiddleware');

// A router az '/admin/audit-logs' útvonalon van csatlakoztatva az index.js-ben,
// ezért itt a gyökér ('/') jelenti magát az '/admin/audit-logs' GET végpontot.
router.get('/', isLoggedIn, hasRole(['admin']), auditLogController.listAuditLogs);

module.exports = router;

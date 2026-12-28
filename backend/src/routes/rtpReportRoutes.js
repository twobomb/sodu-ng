const express = require('express');
const router = express.Router();
const { authenticate } = require('../middlewares/auth');
const { requirePermission } = require('../middlewares/permissionGuard');
const {
    getDepartments,
    preview,
    exportFile,
} = require('../controllers/rtpReportController');

router.use(authenticate);

// Отчёт «Расчёт количества РТП» (право rtp_report.view)
router.get('/departments', requirePermission('rtp_report.view'), getDepartments);
router.post('/preview', requirePermission('rtp_report.view'), preview);
router.post('/export', requirePermission('rtp_report.view'), exportFile);

module.exports = router;

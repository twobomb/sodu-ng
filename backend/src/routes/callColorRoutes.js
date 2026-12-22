const express = require('express');
const router = express.Router();
const { authenticate } = require('../middlewares/auth');
const { requirePermission } = require('../middlewares/permissionGuard');
const { list, create, remove } = require('../controllers/callColorController');

router.use(authenticate);

// Список цветов доступен всем, кто может работать с вызовами
router.get('/', requirePermission('calls.view'), list);
// Управление дополнительными цветами — только с правом calls.manage_colors
router.post('/', requirePermission('calls.manage_colors'), create);
router.delete('/:id', requirePermission('calls.manage_colors'), remove);

module.exports = router;

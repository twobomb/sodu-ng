
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middlewares/auth');
const { requirePermission } = require('../middlewares/permissionGuard');
const {
    getAllUnits,
    getUnitById,
    createUnit,
    updateUnit,
    changeStatus,
    updateMetrics,
    updateSquad,
    reorderUnits,
    getAvailableCalls,
    deleteUnit,
    getUnitHistory,
    getUnitMetricsHistory,
    getGlobalHistory,
    getGridData
} = require('../controllers/unitController');
const { setUnitPersonnel } = require('../controllers/personnelController');
const {
    listRepairs,
    createRepair,
    updateRepair,
    deleteRepair,
} = require('../controllers/unitRepairController');

router.use(authenticate);

// ----- Просмотр -----
router.get('/', requirePermission('units.view'), getAllUnits);
router.get('/grid', requirePermission('units.view'), getGridData);

// ----- История -----
// Глобальный лог — ДО /:id
router.get(
    '/history/global',
    requirePermission('units.view_history'),
    getGlobalHistory
);

// Доступные вызовы для привязки техники (ДО /:id)
router.get(
    '/calls-available',
    requirePermission('units.update_status'),
    getAvailableCalls
);

// ----- Создание -----
router.post('/', requirePermission('units.create'), createUnit);

// ----- Работа с конкретной техникой -----
router.get('/:id', requirePermission('units.view'), getUnitById);
router.get(
    '/:id/history',
    requirePermission('units.view_history'),
    getUnitHistory
);
router.get(
    '/:id/metrics-history',
    requirePermission('units.view_history'),
    getUnitMetricsHistory
);
router.post(
    '/:id/metrics',
    requirePermission('units.update_metrics'),
    updateMetrics
);
router.post(
    '/:id/squad',
    requirePermission('units.update_metrics'),
    updateSquad
);
// Сортировка техники в подразделении (перетаскивание) — ДО /:id
router.put('/order', requirePermission('units.update'), reorderUnits);
router.put('/:id', requirePermission('units.update'), updateUnit);
router.post(
    '/:id/status',
    requirePermission('units.update_status'),
    changeStatus
);
router.delete('/:id', requirePermission('units.delete'), deleteUnit);
// Привязка людей к технике (личный состав того же подразделения)
router.put('/:id/personnel', requirePermission('personnel.update'), setUnitPersonnel);

// ----- Ремонты техники -----
router.get('/:id/repairs', requirePermission('units.view'), listRepairs);
router.post('/:id/repairs', requirePermission('units.repairs_add'), createRepair);
router.put('/repairs/:repairId', requirePermission('units.repairs_manage'), updateRepair);
router.delete('/repairs/:repairId', requirePermission('units.repairs_manage'), deleteRepair);

module.exports = router;
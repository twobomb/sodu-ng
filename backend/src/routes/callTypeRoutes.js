const express = require('express');
const router = express.Router();
const { authenticate } = require('../middlewares/auth');
const { requirePermission } = require('../middlewares/permissionGuard');
const {
    getAll,
    create,
    update,
    remove,
    reorder,
} = require('../controllers/callTypeController');

router.use(authenticate);

// Список типов нужен в карточке вызова и фильтрах (calls.view),
// а также на странице управления справочником (calls.manage_types).
const requireTypeAccess = (req, res, next) => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Не авторизован' });
    if (user.role === 'developer') return next();
    const perms = user.permissions || [];
    if (perms.includes('calls.view') || perms.includes('calls.manage_types')) {
        return next();
    }
    return res.status(403).json({ error: 'Недостаточно прав' });
};

router.get('/', requireTypeAccess, getAll);

// Управление справочником — отдельное право.
router.post('/', requirePermission('calls.manage_types'), create);
router.put('/reorder', requirePermission('calls.manage_types'), reorder);
router.put('/:name', requirePermission('calls.manage_types'), update);
router.delete('/:name', requirePermission('calls.manage_types'), remove);

module.exports = router;

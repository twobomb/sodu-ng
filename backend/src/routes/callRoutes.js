const express = require('express');
const router = express.Router();
const { authenticate } = require('../middlewares/auth');
const { requirePermission } = require('../middlewares/permissionGuard');
const {
    getCalls,
    getMonitorCalls,
    getMunicipalities,
    getCallById,
    getCallHistory,
    createCall,
    updateCall,
    deleteCall,
    restoreCall,
    hardDeleteCall,
    updateCallIdentity,
    updateCallCloseDate,
    setCallStatus,
    setCallUnits,
    addCallEvent,
    updateCallEvent,
    deleteCallEvent,
    getCallDepartments,
    setCallDepartments,
} = require('../controllers/callController');
const {
    getEventTemplates,
    createEventTemplate,
    deleteEventTemplate,
} = require('../controllers/callEventTemplateController');
const {
    getObjectTemplates,
    createObjectTemplate,
    deleteObjectTemplate,
} = require('../controllers/callObjectTemplateController');
const {
    getRtpPositionTemplates,
    createRtpPositionTemplate,
    deleteRtpPositionTemplate,
} = require('../controllers/callRtpPositionTemplateController');
const {
    getObjectParams,
    createObjectParam,
    deleteObjectParam,
    createObjectParamValue,
    deleteObjectParamValue,
} = require('../controllers/callObjectParamController');

// Все маршруты требуют аутентификации
router.use(authenticate);

// Правка полей может требовать разного права в зависимости от статуса вызова
// (обработка → calls.update, закрыт → calls.update_closed), поэтому на уровне
// роута пропускаем того, у кого есть хотя бы одно из этих прав, а финальную
// проверку по фактическому статусу выполняет контроллер.
const requireCallUpdate = (req, res, next) => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Не авторизован' });
    if (user.role === 'developer') return next();
    const perms = user.permissions || [];
    if (perms.includes('calls.update') || perms.includes('calls.update_closed')) {
        return next();
    }
    return res.status(403).json({ error: 'Недостаточно прав' });
};

// ----- Просмотр -----
router.get('/', requirePermission('calls.view'), getCalls);
router.get('/monitor', requirePermission('calls.view'), getMonitorCalls);
router.get('/municipalities', requirePermission('calls.view'), getMunicipalities);
// ----- Типовые фразы хода событий (до /:id, чтобы не попасть под параметр) -----
router.get('/event-templates', requirePermission('calls.view'), getEventTemplates);
router.post('/event-templates', requireCallUpdate, createEventTemplate);
router.delete('/event-templates/:templateId', requireCallUpdate, deleteEventTemplate);
// ----- Справочник значений поля «Объект» (тоже до /:id) -----
router.get('/object-templates', requirePermission('calls.view'), getObjectTemplates);
router.post('/object-templates', requireCallUpdate, createObjectTemplate);
router.delete('/object-templates/:templateId', requireCallUpdate, deleteObjectTemplate);
// ----- Справочник должностей РТП (тоже до /:id) -----
router.get('/rtp-position-templates', requirePermission('calls.view'), getRtpPositionTemplates);
router.post('/rtp-position-templates', requireCallUpdate, createRtpPositionTemplate);
router.delete('/rtp-position-templates/:templateId', requireCallUpdate, deleteRtpPositionTemplate);
// ----- Справочники параметров и значений блока «Объекты» (до /:id) -----
// Просмотр — всем, у кого есть доступ к вызовам; добавление/удаление — только
// пользователям с правом calls.manage_object_params (проверяется в контроллере).
router.get('/object-params', requirePermission('calls.view'), getObjectParams);
router.post('/object-params', requirePermission('calls.view'), createObjectParam);
router.delete('/object-params/:paramId', requirePermission('calls.view'), deleteObjectParam);
router.post('/object-param-values', requirePermission('calls.view'), createObjectParamValue);
router.delete('/object-param-values/:valueId', requirePermission('calls.view'), deleteObjectParamValue);
router.get('/:id', requirePermission('calls.view'), getCallById);

// ----- Создание -----
router.post('/', requirePermission('calls.create'), createCall);

// ----- Редактирование -----
router.put('/:id', requireCallUpdate, updateCall);
// Идентификатор и цвет вызова — отдельным запросом, только с правом calls.edit_identity
router.put('/:id/identity', requirePermission('calls.edit_identity'), updateCallIdentity);
// Дата закрытия вызова — только с правом calls.edit_close_date
router.put('/:id/close-date', requirePermission('calls.edit_close_date'), updateCallCloseDate);
// Удаление вызова — только с правом calls.delete (вызов переводится в статус «Удалён»)
router.delete('/:id', requirePermission('calls.delete'), deleteCall);
// Восстановление удалённого вызова — только с правом calls.restore
router.post('/:id/restore', requirePermission('calls.restore'), restoreCall);
// Безвозвратное удаление вызова из раздела «Удалённые» — только с правом calls.hard_delete
router.delete('/:id/hard', requirePermission('calls.hard_delete'), hardDeleteCall);
router.get('/:id/departments', requirePermission('calls.view'), getCallDepartments);
// История редактирования карточки — только просмотр
router.get('/:id/history', requirePermission('calls.view'), getCallHistory);
router.put('/:id/departments', requireCallUpdate, setCallDepartments);
router.put('/:id/status', requirePermission('calls.update_status'), setCallStatus);
// Привлекаемая техника: добавление — по праву редактирования вызова,
// удаление единицы дополнительно требует calls.remove_units (проверяется в контроллере)
router.put('/:id/units', requireCallUpdate, setCallUnits);
router.post('/:id/events', requireCallUpdate, addCallEvent);
router.put('/:id/events/:eventId', requireCallUpdate, updateCallEvent);
router.delete('/:id/events/:eventId', requireCallUpdate, deleteCallEvent);

module.exports = router;
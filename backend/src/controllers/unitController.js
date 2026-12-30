const unitService = require('../services/unitService');
const unitRepairService = require('../services/unitRepairService');
const callHistoryService = require('../services/callHistoryService');
const pool = require('../db/pool');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');
const { emitForceRefresh } = require('../utils/socketEvents');
const Joi = require('joi');

// Проверка «время уже установлено и меняется»: авто-время хранится с секундами,
// а datetime-local отдаёт минуты — допускаем расхождение до минуты.
const sameMinute = (a, b) => {
    const ta = a ? new Date(a).getTime() : null;
    const tb = b ? new Date(b).getTime() : null;
    if (ta === null || tb === null) return ta === tb;
    return Math.abs(ta - tb) < 60 * 1000;
};

// Есть ли право у пользователя (developer обходит проверки)
const callExistsPermissionInUnitApi = (req, permission) => {
    const user = req.user;
    if (!user) return false;
    if (user.role === 'developer') return true;
    return (user.permissions || []).includes(permission);
};

// Поля дат техники: ключ запроса + формы слова для записи в историю
const UNIT_DATE_FIELDS = [
    { key: 'dispatch_at', single: 'выезда', many: 'выезд' },
    { key: 'arrival_at', single: 'прибытия', many: 'прибытие' },
    { key: 'canceled_at', single: 'отбоя', many: 'отбой' },
    { key: 'return_at', single: 'возвращения', many: 'возвращение' },
];

// ============================================================
// СХЕМЫ
// ============================================================
const createUnitSchema = Joi.object({
    name: Joi.string().min(2).max(200).required(),
    plate_number: Joi.string().allow('', null).max(50),
    type_id: Joi.string().uuid().required(),
    status_id: Joi.string().uuid().allow(null),
    department_id: Joi.string().uuid().required(),
    squad_number: Joi.number().integer().min(1).max(10).allow(null),
    show_in_grid: Joi.boolean().default(true),
});

const updateUnitSchema = Joi.object({
    name: Joi.string().min(2).max(200),
    plate_number: Joi.string().allow('', null).max(50),
    type_id: Joi.string().uuid().required(),
    department_id: Joi.string().uuid(),
    show_in_grid: Joi.boolean(),
});

const changeStatusSchema = Joi.object({
    status_id: Joi.string().uuid().required(),
    comment: Joi.string().max(500).allow('', null),
    call_id: Joi.string().uuid().allow('', null),
    dispatch_at: Joi.string().allow('', null),
    arrival_at: Joi.string().allow('', null),
    canceled_at: Joi.string().allow('', null),
    clear_canceled: Joi.boolean().default(false),
    return_at: Joi.string().allow('', null),
    add_event: Joi.boolean().default(false),
    // Ремонт: при переводе в статус «В ремонте» создаётся запись ремонта
    repair_started_at: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).allow('', null),
    repair_description: Joi.string().max(2000).allow('', null),
    // При выходе из ремонта: true — закрыть открытый ремонт текущей датой,
    // false — оставить ремонт открытым. Не передан — требуется подтверждение.
    confirm_close_repair: Joi.boolean().allow(null),
});

const updateMetricsSchema = Joi.object({
    // Только показатели. Отделение меняется отдельным запросом /:id/squad
    fuel_gasoline: Joi.alternatives().try(Joi.number().min(0), Joi.string().allow('', null)).allow(null).empty(''),
    fuel_diesel: Joi.alternatives().try(Joi.number().min(0), Joi.string().allow('', null)).allow(null).empty(''),
    foam_agent: Joi.alternatives().try(Joi.number().min(0), Joi.string().allow('', null)).allow(null).empty(''),
    powder: Joi.alternatives().try(Joi.number().min(0), Joi.string().allow('', null)).allow(null).empty(''),
    mileage: Joi.alternatives().try(Joi.number().min(0), Joi.string().allow('', null)).allow(null).empty(''),
});

const updateSquadSchema = Joi.object({
    squad_number: Joi.number().integer().min(1).max(10).allow(null).required(),
});

const reorderUnitsSchema = Joi.object({
    unit_ids: Joi.array().items(Joi.string().uuid()).required(),
});

// ============================================================
// Вспомогательная — id подразделений пользователя
// ============================================================
const getUserDepartmentIds = async (userId) => {
    const result = await pool.query(
        'SELECT department_id FROM user_departments WHERE user_id = $1',
        [userId]
    );
    return result.rows.map((row) => row.department_id);
};

// ============================================================
// GET /api/units
// ============================================================
const getAllUnits = asyncHandler(async (req, res) => {
    try {


        const user = req.user;
        const depts = await getUserDepartmentIds(user.id);
        const units = await unitService.getAllUnits(
            user.id,
            user.can_view_all,
            depts
        );
        res.json(units);
    } catch (err) {
        logger.error('Ошибка получения техники: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения техники' });
    }
});

// ============================================================
// GET /api/units/:id
// ============================================================
const getUnitById = asyncHandler(async (req, res) => {
    try {
        const { id } = req.params;
        const unit = await unitService.getUnitById(id);
        if (!unit) {
            return res.status(404).json({ error: 'Техника не найдена' });
        }

        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(unit.department_id)) {
                return res.status(403).json({ error: 'Нет доступа к этой технике' });
            }
        }
        res.json(unit);
    } catch (err) {
        logger.error(
            `Ошибка получения техники ${req.params.id}: ` + err.message,
            {
                stack: err.stack,
                user: req.user?.id,
            }
        );
        res.status(500).json({ error: 'Ошибка получения техники' });
    }
});

// ============================================================
// POST /api/units
// ============================================================
const createUnit = asyncHandler(async (req, res) => {
    const { error, value } = createUnitSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }

    try {
        const user = req.user;

        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(value.department_id)) {
                return res
                    .status(403)
                    .json({ error: 'Нет доступа к этому подразделению' });
            }
        }

        const newUnit = await unitService.createUnit(value, user.id);

        const io = req.app.get('io');
        emitForceRefresh(io, 'units');

        logger.info(`Техника создана: ${newUnit.name}`, {
            unitId: newUnit.id,
            by: user.id,
        });

        res.status(201).json(newUnit);
    } catch (err) {
        logger.error('Ошибка создания техники: ' + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка создания техники' });
    }
});

// ============================================================
// PUT /api/units/:id
// ============================================================
const updateUnit = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = updateUnitSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }

    try {
        const existing = await unitService.getUnitById(id);
        if (!existing) {
            return res.status(404).json({ error: 'Техника не найдена' });
        }

        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(existing.department_id)) {
                return res
                    .status(403)
                    .json({ error: 'Нет доступа к этой технике' });
            }
            if (value.department_id && !depts.includes(value.department_id)) {
                return res
                    .status(403)
                    .json({ error: 'Нет доступа к новому подразделению' });
            }
        }

        const updated = await unitService.updateUnit(id, value, user.id);
        if (!updated) {
            return res.status(404).json({ error: 'Техника не найдена' });
        }

        const io = req.app.get('io');
        emitForceRefresh(io, 'units');

        res.json(updated);
    } catch (err) {
        logger.error(`Ошибка обновления техники ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка обновления техники' });
    }
});

// ============================================================
// POST /api/units/:id/status — смена статуса
// ============================================================
const changeStatus = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = changeStatusSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }

    try {
        const existing = await unitService.getUnitById(id);
        if (!existing) {
            return res.status(404).json({ error: 'Техника не найдена' });
        }

        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(existing.department_id)) {
                return res
                    .status(403)
                    .json({ error: 'Нет доступа к этой технике' });
            }
        }

        // Валидация вызова для привязки (если указан)
        if (value.call_id) {
            const callRes = await pool.query(
                'SELECT id, status FROM calls WHERE id = $1',
                [value.call_id]
            );
            if (!callRes.rows.length) {
                return res.status(400).json({ error: 'Вызов не найден' });
            }
            const call = callRes.rows[0];
            if (call.status !== 'processing') {
                return res.status(400).json({ error: 'Вызов должен быть в статусе «Открытый»' });
            }
            // Доступ проверяем по привязанным подразделениям (call_departments)
            if (!user.can_view_all) {
                const depts = await getUserDepartmentIds(user.id);
                const acc = await pool.query(
                    `SELECT 1 FROM call_departments
                     WHERE call_id = $1 AND department_id = ANY($2) LIMIT 1`,
                    [value.call_id, depts]
                );
                if (!acc.rows.length) {
                    return res.status(403).json({ error: 'Нет доступа к выбранному вызову' });
                }
            }
        }

        // Предыдущие даты техники по этому вызову — нужны, чтобы понять,
        // что именно изменилось (для журнала истории вызова)
        let prevDates = null;
        if (value.call_id) {
            const prevRes = await pool.query(
                `SELECT dispatch_at, arrival_at, return_at, canceled_at
                   FROM call_units WHERE call_id = $1 AND unit_id = $2`,
                [value.call_id, id]
            );
            prevDates = prevRes.rows[0] || null;
        }

        // Повторное изменение уже установленного времени техники — только по праву
        if (!callExistsPermissionInUnitApi(req, 'calls.edit_set_times')) {
            const fields = ['dispatch_at', 'arrival_at', 'return_at', 'canceled_at'];
            const locked = fields.find(
                (k) =>
                    value[k] !== undefined &&
                    value[k] !== null &&
                    value[k] !== '' &&
                    prevDates?.[k] &&
                    !sameMinute(prevDates[k], value[k])
            );
            if (locked) {
                return res.status(403).json({
                    error:
                        'Время уже установлено. Повторно изменять время может пользователь ' +
                        'с правом «Повторное изменение времени».',
                });
            }
            if (value.clear_canceled && prevDates?.canceled_at) {
                return res.status(403).json({
                    error:
                        'Время отбоя уже установлено. Снять его может пользователь ' +
                        'с правом «Повторное изменение времени».',
                });
            }
        }

        // ---------- Ремонты: проверки перед сменой статуса ----------
        const normStatus = (s) => String(s || '').trim().toLowerCase().replace(/ё/g, 'е');
        const selectedStatusRes = await pool.query(
            'SELECT name FROM unit_statuses WHERE id = $1',
            [value.status_id]
        );
        if (!selectedStatusRes.rows.length) {
            return res.status(400).json({ error: 'Статус не найден' });
        }
        const selectedStatusName = selectedStatusRes.rows[0].name;
        const isRepairSelected = normStatus(selectedStatusName) === 'в ремонте';
        const isRepairCurrent = normStatus(existing.status_name) === 'в ремонте';
        const statusWillChange = String(existing.status_id || '') !== String(value.status_id);

        const openRepair = statusWillChange ? await unitRepairService.findOpen(id) : null;

        // Перевод в «В ремонте» создаёт ремонт — нужно право на добавление
        if (
            statusWillChange &&
            isRepairSelected &&
            !isRepairCurrent &&
            !callExistsPermissionInUnitApi(req, 'units.repairs_add')
        ) {
            return res.status(403).json({
                error: 'Недостаточно прав для добавления ремонта',
            });
        }

        // Выход из ремонта при незакрытом ремонте — требуется подтверждение
        if (
            statusWillChange &&
            isRepairCurrent &&
            !isRepairSelected &&
            openRepair &&
            value.confirm_close_repair === undefined
        ) {
            return res.status(409).json({
                error: 'У техники есть незакрытый ремонт',
                requires_repair_close_confirmation: true,
                repair: openRepair,
            });
        }

        const result = await unitService.changeStatus(
            id,
            value.status_id,
            user.id,
            {
                callId: value.call_id || null,
                dispatchAt: value.dispatch_at || null,
                arrivalAt: value.arrival_at || null,
                returnAt: value.return_at || null,
                canceledAt: value.canceled_at || null,
                clearCanceled: !!value.clear_canceled,
                addEvent: !!value.add_event,
                comment: value.comment || null,
            }
        );

        if (!result.ok) {
            const messages = {
                not_found: 'Техника не найдена',
                status_not_found: 'Статус не найден',
            };
            const status = result.reason === 'not_found' ? 404 : 400;
            return res.status(status).json({ error: messages[result.reason] });
        }

        // Ремонты: создание при переводе в «В ремонте» и закрытие при выходе
        if (!result.noChange) {
            if (isRepairSelected && !isRepairCurrent) {
                await unitRepairService.createRepair({
                    unitId: id,
                    startedAt: value.repair_started_at || null,
                    endedAt: null,
                    description: value.repair_description || null,
                    createdBy: user.id,
                });
            }
            if (
                isRepairCurrent &&
                !isRepairSelected &&
                openRepair &&
                value.confirm_close_repair === true
            ) {
                await unitRepairService.closeOpenRepair(id);
            }
        }

        // Журнал вызова: изменение времени выезда / прибытия / возвращения техники
        if (value.call_id) {
            const changed = UNIT_DATE_FIELDS.filter(
                (f) => value[f.key] && !sameMinute(prevDates?.[f.key], value[f.key])
            );
            if (changed.length) {
                const unitName = result.unit?.name || existing.name;
                const note = changed.length === 1
                    ? `Изменено время ${changed[0].single} техники: ${unitName}`
                    : `Изменено время техники (${changed.map((f) => f.many).join(', ')}): ${unitName}`;
                await callHistoryService.addEntry({
                    callId: value.call_id,
                    userId: user.id,
                    username: user.username,
                    action: callHistoryService.ACTIONS.UNITS,
                    note,
                });
            }
        }

        const io = req.app.get('io');
        if (io && !result.noChange) {
            const payload = {
                unit_id: result.unit.id,
                unit_name: result.unit.name,
                department_id: result.unit.department_id,
                department_name: result.unit.department_name,
                status_id: result.unit.status_id,
                status_name: result.unit.status_name,
                status_short_name: result.unit.status_short_name,
                status_color: result.unit.status_color,
                changed_at: new Date().toISOString(),
            };

            // Отправляем:
            //   1. Всем админам/developer'ам — они в комнате 'depts:all'
            //   2. Всем, кто привязан к этому подразделению — они в комнате 'dept:<uuid>'
            // Socket.IO дедуплицирует — если сокет в обеих комнатах, событие придёт один раз.
            io.to(`dept:${result.unit.department_id}`)
                .to('depts:all')
                .emit('unit:status_changed', payload);

            emitForceRefresh(io, 'units');
        }

        logger.info(
            `Статус техники ${existing.name} изменён на ${result.unit.status_name}`,
            { unitId: id, by: user.id, noChange: result.noChange }
        );

        res.json(result.unit);
    } catch (err) {
        logger.error(`Ошибка смены статуса техники ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка смены статуса' });
    }
});

// ============================================================
// DELETE /api/units/:id
// ============================================================
const deleteUnit = asyncHandler(async (req, res) => {
    const { id } = req.params;

    try {
        const existing = await unitService.getUnitById(id);
        if (!existing) {
            return res.status(404).json({ error: 'Техника не найдена' });
        }

        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(existing.department_id)) {
                return res
                    .status(403)
                    .json({ error: 'Нет доступа к этой технике' });
            }
        }

        const deleted = await unitService.deleteUnit(id);
        if (!deleted) {
            return res.status(404).json({ error: 'Техника не найдена' });
        }

        const io = req.app.get('io');
        emitForceRefresh(io, 'units');

        logger.info(`Техника удалена: ${existing.name}`, {
            unitId: id,
            by: user.id,
        });

        res.json({ message: 'Техника удалена' });
    } catch (err) {
        logger.error(`Ошибка удаления техники ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка удаления техники' });
    }
});
// ============================================================
// GET /api/units/:id/history
// ============================================================
const getUnitHistory = asyncHandler(async (req, res) => {
    const { id } = req.params;
    try {
        const existing = await unitService.getUnitById(id);
        if (!existing) {
            return res.status(404).json({ error: 'Техника не найдена' });
        }

        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(existing.department_id)) {
                return res.status(403).json({ error: 'Нет доступа' });
            }
        }

        const limit = Math.min(Number(req.query.limit) || 50, 200);
        const beforeChangedAt = req.query.before_changed_at || null;
        const beforeId = req.query.before_id || null;
        const before =
            beforeChangedAt && beforeId
                ? { changed_at: beforeChangedAt, id: beforeId }
                : null;

        const result = await unitService.getUnitHistory(id, { limit, before });
        res.json(result);
    } catch (err) {
        logger.error(`Ошибка получения истории техники ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения истории' });
    }
});

// ============================================================
// GET /api/units/history/global
// ============================================================
const getGlobalHistory = asyncHandler(async (req, res) => {
    try {
        const user = req.user;
        const depts = await getUserDepartmentIds(user.id);
        const limit = Math.min(Number(req.query.limit) || 50, 200);
        const before = req.query.before || null;

        const history = await unitService.getGlobalHistory(
            user.id,
            user.can_view_all,
            depts,
            { limit, before }
        );

        res.json(history);
    } catch (err) {
        logger.error('Ошибка получения глобальной истории: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения истории' });
    }
});

// ============================================================
// GET /api/units/:id/metrics-history?metric=gasoline|diesel|foam|powder|mileage
// История показателей техники для графика.
// ============================================================
const getUnitMetricsHistory = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const metric = req.query.metric || null;
    try {
        const unit = await unitService.getUnitById(id);
        if (!unit) return res.status(404).json({ error: 'Техника не найдена' });

        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(unit.department_id)) {
                return res.status(403).json({ error: 'Нет доступа к этой технике' });
            }
        }

        const rows = await unitService.getUnitMetricsHistory(id, metric);
        res.json(rows);
    } catch (err) {
        logger.error(`Ошибка получения истории показателей ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения истории показателей' });
    }
});

// ============================================================
// GET /api/units/grid?sort=default|dynamic
// ============================================================
const getGridData = asyncHandler(async (req, res) => {
    try {
        const user = req.user;
        const depts = await getUserDepartmentIds(user.id);
        const sort = req.query.sort === 'dynamic' ? 'dynamic' : 'default';

        const grid = await unitService.getGridData(
            user.id,
            user.can_view_all,
            depts,
            sort
        );

        res.json(grid);
    } catch (err) {
        logger.error('Ошибка получения сетки техники: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения сетки техники' });
    }
});

// ============================================================
// GET /api/units/calls-available — доступные вызовы для привязки
// ============================================================
const getAvailableCalls = asyncHandler(async (req, res) => {
    try {
        const user = req.user;
        const calls = await unitService.getAvailableCalls(user.id, user.can_view_all);
        res.json(calls);
    } catch (err) {
        logger.error('Ошибка получения доступных вызовов: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения доступных вызовов' });
    }
});

// ============================================================
// POST /api/units/:id/metrics — показатели техники + история
// ============================================================
const updateMetrics = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = updateMetricsSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const existing = await unitService.getUnitById(id);
        if (!existing) return res.status(404).json({ error: 'Техника не найдена' });

        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(existing.department_id)) {
                return res.status(403).json({ error: 'Нет доступа к этой технике' });
            }
        }

        const updated = await unitService.updateMetrics(id, value, user.id);
        const io = req.app.get('io');
        if (io) emitForceRefresh(io, 'units');
        res.json(updated);
    } catch (err) {
        logger.error(`Ошибка обновления показателей техники ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка обновления показателей' });
    }
});

// ============================================================
// POST /api/units/:id/squad — изменение только отделения
// ============================================================
const updateSquad = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = updateSquadSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const existing = await unitService.getUnitById(id);
        if (!existing) return res.status(404).json({ error: 'Техника не найдена' });

        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            if (!depts.includes(existing.department_id)) {
                return res.status(403).json({ error: 'Нет доступа к этой технике' });
            }
        }

        const updated = await unitService.updateSquad(id, value.squad_number);
        if (!updated) return res.status(404).json({ error: 'Техника не найдена' });

        const io = req.app.get('io');
        if (io) emitForceRefresh(io, 'units');
        res.json(updated);
    } catch (err) {
        logger.error(`Ошибка изменения отделения техники ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка изменения отделения' });
    }
});

// ============================================================
// PUT /api/units/order — порядок техники в подразделении
// ============================================================
const reorderUnits = asyncHandler(async (req, res) => {
    const { error, value } = reorderUnitsSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }
    const unitIds = [...new Set(value.unit_ids)];
    if (!unitIds.length) {
        return res.status(400).json({ error: 'Нет техники для сортировки' });
    }

    try {
        const user = req.user;
        if (!user.can_view_all) {
            const depts = await getUserDepartmentIds(user.id);
            const rows = await pool.query(
                'SELECT id, department_id FROM units WHERE id = ANY($1)',
                [unitIds]
            );
            const byId = new Map(rows.rows.map((r) => [r.id, r.department_id]));
            for (const id of unitIds) {
                const dept = byId.get(id);
                if (!dept) {
                    return res.status(404).json({ error: 'Техника не найдена' });
                }
                if (!depts.includes(dept)) {
                    return res.status(403).json({ error: 'Нет доступа к этой технике' });
                }
            }
        }

        await unitService.reorderUnits(unitIds);
        const io = req.app.get('io');
        if (io) emitForceRefresh(io, 'units');
        res.json({ ok: true });
    } catch (err) {
        logger.error(`Ошибка сортировки техники: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка сортировки техники' });
    }
});

// ============================================================
// ЭКСПОРТ
// ============================================================
module.exports = {
    getAllUnits,
    getUnitById,
    createUnit,
    updateUnit,
    changeStatus,
    updateMetrics,
    updateSquad,
    getAvailableCalls,
    deleteUnit,
    reorderUnits,
    getUnitHistory,
    getUnitMetricsHistory,
    getGlobalHistory,
    getGridData,
};
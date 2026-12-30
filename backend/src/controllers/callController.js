const callService = require('../services/callService');
const callTypeService = require('../services/callTypeService');
const callSampleService = require('../services/callSampleService');
const callHistoryService = require('../services/callHistoryService');
const messageService = require('../services/messageService');
const pool = require('../db/pool');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');
const { emitForceRefresh, emitNewCall, emitCallAccessGranted, emitUnitsAdded, emitNewCallForAllViewUsers } = require('../utils/socketEvents');
const Joi = require('joi');

const CALL_RANKS = callService.CALL_RANKS;
const CALL_STATUSES = callService.CALL_STATUSES;

// Валидируем строки дат (приходят как ISO-строка или пустая строка / null)
const datetimeField = Joi.string().allow('', null);

const intField = Joi.number().integer().min(0).allow('', null).empty('');

const personDead = Joi.object({
    fio: Joi.string().allow('', null),
    birth_date: Joi.string().allow('', null),
});
const personInjured = Joi.object({
    fio: Joi.string().allow('', null),
    birth_date: Joi.string().allow('', null),
    diagnosis: Joi.string().allow('', null),
    hospitalization: Joi.string().allow('', null),
    hospital: Joi.string().allow('', null),
});
const personRescued = Joi.object({
    fio: Joi.string().allow('', null),
    birth_date: Joi.string().allow('', null),
});
const fireLeader = Joi.object({
    fio: Joi.string().allow('', null),
    position: Joi.string().allow('', null),
});

const createCallSchema = Joi.object({
    type: Joi.string().trim().max(300).allow('', null),
});

const updateCallSchema = Joi.object({
    type: Joi.string().trim().max(300).allow('', null),
    rank: Joi.string().valid(...CALL_RANKS).allow('', null),
    message_received_at: datetimeField,
    address: Joi.string().max(500).allow('', null),
    object_name: Joi.string().trim().max(300).allow('', null),
    localization_at: datetimeField,
    open_fire_eliminated_at: datetimeField,
    fire_eliminated_at: datetimeField,
    first_barrel_at: datetimeField,
    description: Joi.string().max(10000).allow('', null),
    area_type: Joi.string().valid('urban', 'rural').allow('', null),
    fire_category_id: Joi.string().uuid().allow('', null),
    fire_cause_id: Joi.string().uuid().allow('', null),
    fire_cause_other: Joi.string().max(1000).allow('', null),
    not_accounted_fire: Joi.boolean().allow('', null),
    not_accounted_reason_id: Joi.string().uuid().allow('', null),
    victims_dead_total: intField,
    victims_dead_children: intField,
    victims_dead_data: Joi.array().items(personDead).default([]),
    victims_injured_total: intField,
    victims_injured_children: intField,
    victims_injured_data: Joi.array().items(personInjured).default([]),
    victims_rescued_total: intField,
    victims_rescued_children: intField,
    victims_rescued_data: Joi.array().items(personRescued).default([]),
    victims_evacuated_total: intField,
    victims_evacuated_children: intField,
    dtp_circumstances: Joi.string().allow('', null),
    dtp_vehicle_marks: Joi.array()
        .items(Joi.object({ mark: Joi.string().allow('', null) }))
        .default([]),
    dtp_work_description: Joi.string().allow('', null),
    fire_leaders: Joi.array()
        .items(fireLeader)
        .default([]),
    fire_extinguishing_means: Joi.array()
        .items(Joi.object({
            uid: Joi.string().max(64).allow('', null),
            name: Joi.string().max(300).allow('', null),
            qty: Joi.alternatives().try(Joi.number().min(0), Joi.string().allow('', null)).allow(null).empty(''),
            text: Joi.string().max(1000).allow('', null),
        }))
        .default([]),
    gdzs_used: Joi.boolean().allow('', null),
    gdzs_units: Joi.array()
        .items(Joi.object({
            // Подразделение (текстом, свободная форма), в котором состоит звено
            subdivision: Joi.string().max(300).allow('', null),
            people: intField.default(0),
            minutes: intField.default(0),
        }))
        .default([]),
    objects: Joi.array()
        .items(Joi.object({
            items: Joi.array()
                .items(Joi.object({
                    param: Joi.string().max(300).allow('', null),
                    value: Joi.string().max(1000).allow('', null),
                }))
                .default([]),
        }))
        .default([]),
}).min(1);

const setStatusSchema = Joi.object({
    status: Joi.string().valid(...CALL_STATUSES).required(),
});

// Идентификатор (название) и цвет вызова — ручное редактирование
const identitySchema = Joi.object({
    call_code: Joi.string().trim().min(1).max(100).required(),
    color: Joi.string().pattern(/^#[0-9a-fA-F]{6}$/).allow('', null),
});

// Дата закрытия вызова — ручное редактирование установленной даты
const closeDateSchema = Joi.object({
    closed_at: Joi.string().allow('', null).required(),
});

const setUnitsSchema = Joi.object({
    unit_ids: Joi.array().items(Joi.string().uuid()).default([]),
});

const setDepartmentsSchema = Joi.object({
    department_ids: Joi.array().items(Joi.string().uuid()).default([]),
});

const addEventSchema = Joi.object({
    event_at: Joi.string().required(),
    text: Joi.string().min(1).max(5000).required(),
});

// ============================================================
// Вспомогательные
// ============================================================
const callExistsPermission = (req, permission) => {
    const user = req.user;
    if (!user) return false;
    if (user.role === 'developer') return true;
    return (user.permissions || []).includes(permission);
};

// Можно ли редактировать поля вызова:
//  - открыт / подготовка отчёта → нужно calls.update
//  - закрыт → нужно calls.update_closed
const canEditCall = (req, call) => {
    if (call.status === 'deleted') return false;
    if (call.status === 'closed') {
        return callExistsPermission(req, 'calls.update_closed');
    }
    return callExistsPermission(req, 'calls.update');
};

// Время вызова, повторное изменение которого требует отдельного права
const CALL_TIME_FIELDS = [
    'message_received_at',
    'localization_at',
    'open_fire_eliminated_at',
    'fire_eliminated_at',
    'first_barrel_at',
];

// Сравнение моментов времени с допуском 1 секунда (поле ввода — до минуты)
const sameMoment = (a, b) => {
    const ta = a ? new Date(a).getTime() : null;
    const tb = b ? new Date(b).getTime() : null;
    if (ta === null || tb === null) return ta === tb;
    return Math.abs(ta - tb) < 1000;
};

// Для проверки «время уже установлено и меняется»: авто-время хранится с секундами,
// а поле datetime-local отдаёт минуты — сравниваем с допуском в минуту.
const sameMinute = (a, b) => {
    const ta = a ? new Date(a).getTime() : null;
    const tb = b ? new Date(b).getTime() : null;
    if (ta === null || tb === null) return ta === tb;
    return Math.abs(ta - tb) < 60 * 1000;
};

// Проверить доступ пользователя к каждой единице техники
const assertUnitAccess = async (user, unitIds) => {
    if (!unitIds.length) return;
    if (user.can_view_all) return;

    const deps = await callService.getUserDepartmentIds(user.id);
    if (!deps.length) return;

    const res = await pool.query(
        `SELECT id, department_id FROM units WHERE id = ANY($1)`,
        [unitIds]
    );
    const byId = new Map(res.rows.map((r) => [r.id, r.department_id]));
    for (const unitId of unitIds) {
        const dept = byId.get(unitId);
        if (!dept) {
            const err = new Error('Техника не найдена');
            err.status = 400;
            throw err;
        }
        if (!deps.includes(dept)) {
            const err = new Error('Нет доступа к технике одного из подразделений');
            err.status = 403;
            throw err;
        }
    }
};

// ============================================================
// GET /api/calls — список с пагинацией и фильтрами
// ============================================================
const getCalls = asyncHandler(async (req, res) => {
    try {
        const filters = {
            status: req.query.status || 'all',
            type: req.query.type || 'all',
            municipality: req.query.municipality || 'all',
            search: req.query.search || '',
            created_from: req.query.created_from || null,
            created_to: req.query.created_to || null,
            received_from: req.query.received_from || null,
            received_to: req.query.received_to || null,
            closed_from: req.query.closed_from || null,
            closed_to: req.query.closed_to || null,
            page: req.query.page,
            pageSize: req.query.pageSize,
        };

        // Фильтр по сохранённой выборке: либо определение строкой (sample),
        // либо идентификатор сохранённой выборки (sample_id) — тогда берём её определение.
        if (req.query.sample) {
            filters.sample = String(req.query.sample);
        } else if (req.query.sample_id) {
            const definition = await callSampleService.getDefinition(req.query.sample_id);
            if (definition) filters.sample = JSON.stringify(definition);
        }
        const result = await callService.getCalls(filters, {
            canViewAll: req.user.can_view_all,
            departmentIds: await callService.getUserDepartmentIds(req.user.id),
            // Право видеть/восстанавливать удалённые вызовы и право их
            // безвозвратно удалять
            canRestore: callExistsPermission(req, 'calls.restore'),
            canViewDeleted:
                callExistsPermission(req, 'calls.restore') ||
                callExistsPermission(req, 'calls.hard_delete'),
        });
        res.json(result);
    } catch (err) {
        logger.error('Ошибка получения вызовов: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения вызовов' });
    }
});

// ============================================================
// GET /api/calls/monitor — мониторинг вызовов в обработке
// ============================================================
const getMonitorCalls = asyncHandler(async (req, res) => {
    try {
        const depts = await callService.getUserDepartmentIds(req.user.id);
        const rows = await callService.getMonitorCalls(
            req.user.id,
            req.user.can_view_all,
            depts
        );
        res.json(rows);
    } catch (err) {
        logger.error('Ошибка мониторинга вызовов: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка мониторинга вызовов' });
    }
});

// ============================================================
// GET /api/calls/municipalities — округа, доступные пользователю
// ============================================================
const getMunicipalities = asyncHandler(async (req, res) => {
    try {
        const rows = await callService.getAccessibleMunicipalities(
            req.user.id,
            req.user.can_view_all
        );
        res.json(rows);
    } catch (err) {
        logger.error('Ошибка получения округов: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения округов' });
    }
});

// ============================================================
// GET /api/calls/:id
// ============================================================
const getCallById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        // Доступ к карточке: can_view_all видит всё, остальные — по привязанным подразделениям.
        // Удалённый вызов доступен пользователям с правом восстановления
        // или безвозвратного удаления — независимо от привязки.
        const canSeeDeleted = call.status === 'deleted' && (
            callExistsPermission(req, 'calls.restore') ||
            callExistsPermission(req, 'calls.hard_delete')
        );
        if (!req.user.can_view_all && !canSeeDeleted) {
            const depts = await callService.getUserDepartmentIds(req.user.id);
            const vis = await pool.query(
                `SELECT 1 FROM call_departments
                 WHERE call_id = $1 AND department_id = ANY($2) LIMIT 1`,
                [id, depts]
            );
            if (!vis.rows.length) {
                return res.status(403).json({ error: 'Нет доступа к этому вызову' });
            }
        }

        res.json(call);
    } catch (err) {
        logger.error(`Ошибка получения вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения вызова' });
    }
});

// ============================================================
// POST /api/calls — создание нового (пустые поля, тип «Пожар»)
// ============================================================
const createCall = asyncHandler(async (req, res) => {
    try {
        const { error, value } = createCallSchema.validate(req.body || {});
        if (error) return res.status(400).json({ error: error.details[0].message });

        const typeName = value.type?.trim() || 'Пожар';
        const callType = await callTypeService.getByName(typeName);
        if (!callType) {
            return res.status(400).json({ error: 'Выбранный тип вызова не найден в справочнике' });
        }

        const call = await callService.createCall(req.user.id, req.user.can_view_all, typeName);

        // Первая запись истории — кто и когда создал карточку
        await callHistoryService.addEntry({
            callId: call.id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.CREATED,
            note: 'Карточка вызова создана',
        });

        const io = req.app.get('io');
        if (req.user.can_view_all) {
            emitNewCall(io, call);
        } else {
            // Обычный пользователь создал вызов — все пользователи с доступом
            // ко всем вызовам получают отдельное всплывающее уведомление.
            const departments = await callService.getCallDepartments(call.id);
            const allViewUsers = await callService.getUsersWithAllCallsAccess(req.user.id);
            emitNewCallForAllViewUsers(
                io,
                allViewUsers,
                call,
                departments,
                req.user.username
            );
            // Пользователям подразделений — обычный сигнал call:created,
            // но без комнаты depts:all (её получатели уведомлены выше).
            emitNewCall(io, call, { includeAll: false });
        }
        emitForceRefresh(io, 'calls');
        res.status(201).json(call);
    } catch (err) {
        logger.error('Ошибка создания вызова: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка создания вызова' });
    }
});

// ============================================================
// PUT /api/calls/:id — редактирование полей
// ============================================================
const updateCall = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = updateCallSchema.validate(req.body, { stripUnknown: true });
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }

    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        if (!canEditCall(req, call)) {
            return res.status(403).json({
                error: call.status === 'closed'
                    ? 'Вызов закрыт. Редактировать могут только пользователи с правом правки закрытых вызовов.'
                    : 'Недостаточно прав для редактирования вызова',
            });
        }

        if (value.type) {
            const exists = await callTypeService.exists(value.type);
            if (!exists) {
                return res.status(400).json({ error: 'Выбранный тип вызова не найден в справочнике' });
            }
        }

        // Повторное изменение уже установленного времени — только по праву
        if (!callExistsPermission(req, 'calls.edit_set_times')) {
            const lockedField = CALL_TIME_FIELDS.find(
                (k) =>
                    value[k] !== undefined &&
                    value[k] !== null &&
                    value[k] !== '' &&
                    call[k] &&
                    !sameMinute(call[k], value[k])
            );
            if (lockedField) {
                return res.status(403).json({
                    error:
                        'Время уже установлено. Повторно изменять время может пользователь ' +
                        'с правом «Повторное изменение времени».',
                });
            }
        }

        const updated = await callService.updateCall(id, value);

        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.UPDATED,
            note: 'Информация или параметры полей были изменены',
        });

        const io = req.app.get('io');
        emitForceRefresh(io, 'calls');
        res.json(updated);
    } catch (err) {
        if (err.status === 403 || err.status === 400) {
            return res.status(err.status).json({ error: err.message });
        }
        logger.error(`Ошибка обновления вызова ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка обновления вызова' });
    }
});

// ============================================================
// PUT /api/calls/:id/status — смена статуса
// ============================================================
const setCallStatus = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = setStatusSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }

    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        if (!callExistsPermission(req, 'calls.update_status')) {
            return res.status(403).json({ error: 'Недостаточно прав для смены статуса' });
        }

        // Закрытие вызова — отдельное право (по умолчанию только у администратора)
        if (value.status === 'closed' && !callExistsPermission(req, 'calls.close')) {
            return res.status(403).json({
                error: 'Недостаточно прав для закрытия вызова (право «Закрытие вызова»)',
            });
        }

        if (call.status === 'deleted') {
            return res.status(400).json({ error: 'Вызов удалён. Сначала восстановите его.' });
        }

        // С закрытого вызова статус может менять только тот, кто может
        // редактировать закрытые вызовы
        if (call.status === 'closed' && !callExistsPermission(req, 'calls.update_closed')) {
            return res.status(403).json({
                error: 'Вызов закрыт. Менять статус могут только пользователи с правом правки закрытых вызовов.',
            });
        }

        const updated = await callService.setCallStatus(id, value.status);

        // История: кто и когда сменил статус (Открытый / Закрыт / Подготовка отчёта)
        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.STATUS,
            note: callHistoryService.statusNote(value.status),
        });

        const io = req.app.get('io');
        emitForceRefresh(io, 'calls');
        res.json(updated);
    } catch (err) {
        logger.error(`Ошибка смены статуса вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка смены статуса' });
    }
});

// ============================================================
// PUT /api/calls/:id/units — привлекаемая техника
// ============================================================
const setCallUnits = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = setUnitsSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }

    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        if (!canEditCall(req, call)) {
            return res.status(403).json({
                error: call.status === 'closed'
                    ? 'Вызов закрыт. Редактировать могут только пользователи с правом правки закрытых вызовов.'
                    : 'Недостаточно прав для редактирования вызова',
            });
        }

        const uniqueIds = [...new Set(value.unit_ids)];
        // Доступ пользователя к самому вызову (по привязанным подразделениям)
        if (!req.user.can_view_all) {
            const depts = await callService.getUserDepartmentIds(req.user.id);
            const vis = await pool.query(
                `SELECT 1 FROM call_departments
                 WHERE call_id = $1 AND department_id = ANY($2) LIMIT 1`,
                [id, depts]
            );
            if (!vis.rows.length) {
                return res.status(403).json({ error: 'Нет доступа к этому вызову' });
            }
        }

        // Проверяем доступ только к ВНОВЬ добавляемой технике.
        // Удаление техники не требует доступа, а уже прикреплённая техника
        // других подразделений не должна блокировать добавление своей.
        const currentUnitIds = (call.units || []).map((u) => u.unit_id);
        const addedIds = uniqueIds.filter((uid) => !currentUnitIds.includes(uid));
        // Удаление техники из вызова — отдельное право (calls.remove_units).
        // Без него набор привлекаемой техники можно только пополнять.
        const removedIds = currentUnitIds.filter((uid) => !uniqueIds.includes(uid));
        if (removedIds.length && !callExistsPermission(req, 'calls.remove_units')) {
            return res.status(403).json({
                error: 'Недостаточно прав для удаления техники из вызова',
            });
        }
        await assertUnitAccess(req.user, addedIds);

        await callService.setCallUnits(id, uniqueIds);
        const updated = await callService.getCallById(id);

        // История: добавление и удаление техники — отдельными записями,
        // с краткими названиями единиц техники.
        if (addedIds.length || removedIds.length) {
            const nameRes = await pool.query(
                'SELECT id, name FROM units WHERE id = ANY($1)',
                [[...addedIds, ...removedIds]]
            );
            const nameById = new Map(nameRes.rows.map((r) => [r.id, r.name]));
            const namesOf = (ids) => ids.map((uid) => nameById.get(uid)).filter(Boolean);

            if (addedIds.length) {
                const names = callHistoryService.joinNames(namesOf(addedIds));
                await callHistoryService.addEntry({
                    callId: id,
                    userId: req.user.id,
                    username: req.user.username,
                    action: callHistoryService.ACTIONS.UNITS,
                    note: (addedIds.length === 1
                        ? 'Добавлена единица техники'
                        : 'Добавлены единицы техники')
                        + (names ? `: ${names}` : ''),
                });
            }
            if (removedIds.length) {
                const names = callHistoryService.joinNames(namesOf(removedIds));
                await callHistoryService.addEntry({
                    callId: id,
                    userId: req.user.id,
                    username: req.user.username,
                    action: callHistoryService.ACTIONS.UNITS,
                    note: (removedIds.length === 1
                        ? 'Удалена единица техники'
                        : 'Удалены единицы техники')
                        + (names ? `: ${names}` : ''),
                });
            }
        }

        const io = req.app.get('io');

        // Уведомление «техника привязана к вызову» — пользователям, у которых
        // есть доступ к подразделению добавленной техники.
        if (addedIds.length) {
            const addedUnits = (updated.units || []).filter((unit) =>
                addedIds.includes(unit.unit_id)
            );
            const departmentIds = [
                ...new Set(addedUnits.map((unit) => unit.department_id).filter(Boolean)),
            ];
            if (departmentIds.length) {
                const recipients = await callService.getUsersForUnitAddedNotification(
                    id,
                    departmentIds,
                    req.user.id
                );
                emitUnitsAdded(io, recipients, updated, addedUnits);
            }
        }

        emitForceRefresh(io, 'calls');
        res.json(updated);
    } catch (err) {
        if (err.status === 403 || err.status === 400) {
            return res.status(err.status).json({ error: err.message });
        }
        logger.error(`Ошибка привязки техники вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка привязки техники' });
    }
});

// ============================================================
// POST /api/calls/:id/events — добавить ход событий
// ============================================================
const addCallEvent = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = addEventSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }

    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        if (!canEditCall(req, call)) {
            return res.status(403).json({
                error: call.status === 'closed'
                    ? 'Вызов закрыт. Редактировать могут только пользователи с правом правки закрытых вызовов.'
                    : 'Недостаточно прав для добавления событий',
            });
        }

        const event = await callService.addCallEvent(id, req.user.id, value);

        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.EVENTS,
            note: 'Добавлен элемент хода событий',
        });

        const io = req.app.get('io');
        emitForceRefresh(io, 'calls');
        res.status(201).json(event);
    } catch (err) {
        logger.error(`Ошибка добавления события вызова ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка добавления события' });
    }
});

// ============================================================
// PUT /api/calls/:id/events/:eventId — редактировать ход событий
// Права те же, что и на удаление события (canEditCall).
// ============================================================
const updateCallEvent = asyncHandler(async (req, res) => {
    const { id, eventId } = req.params;
    const { error, value } = addEventSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ error: error.details[0].message });
    }

    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        if (!canEditCall(req, call)) {
            return res.status(403).json({
                error: call.status === 'closed'
                    ? 'Вызов закрыт. Редактировать могут только пользователи с правом правки закрытых вызовов.'
                    : 'Недостаточно прав для редактирования событий',
            });
        }

        const event = await callService.updateCallEvent(id, eventId, value);
        if (!event) return res.status(404).json({ error: 'Событие не найдено' });

        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.EVENTS,
            note: 'Изменён элемент хода событий',
        });

        const io = req.app.get('io');
        emitForceRefresh(io, 'calls');
        res.json(event);
    } catch (err) {
        logger.error(`Ошибка изменения события вызова ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка изменения события' });
    }
});

// ============================================================
// DELETE /api/calls/:id/events/:eventId
// ============================================================
const deleteCallEvent = asyncHandler(async (req, res) => {
    const { id, eventId } = req.params;
    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        if (!canEditCall(req, call)) {
            return res.status(403).json({
                error: call.status === 'closed'
                    ? 'Вызов закрыт. Редактировать могут только пользователи с правом правки закрытых вызовов.'
                    : 'Недостаточно прав для редактирования вызова',
            });
        }

        const deleted = await callService.deleteCallEvent(id, eventId);
        if (!deleted) return res.status(404).json({ error: 'Событие не найдено' });

        // История: удаление элемента хода событий (без подробностей)
        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.EVENTS,
            note: 'Удалён элемент хода событий',
        });

        const io = req.app.get('io');
        emitForceRefresh(io, 'calls');
        res.json({ ok: true });
    } catch (err) {
        logger.error(`Ошибка удаления события вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка удаления события' });
    }
});

// ============================================================
// GET /api/calls/:id/departments — привязанные подразделения
// ============================================================
const getCallDepartments = asyncHandler(async (req, res) => {
    const { id } = req.params;
    try {
        const rows = await callService.getCallDepartments(id);
        res.json(rows);
    } catch (err) {
        logger.error(`Ошибка получения подразделений вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения подразделений' });
    }
});

// ============================================================
// PUT /api/calls/:id/departments — обновить привязку подразделений
// ============================================================
const setCallDepartments = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = setDepartmentsSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });
        if (!canEditCall(req, call)) {
            return res.status(403).json({
                error: call.status === 'closed'
                    ? 'Вызов закрыт. Редактировать могут только пользователи с правом правки закрытых вызовов.'
                    : 'Недостаточно прав для изменения доступа',
            });
        }

        const user = req.user;
        const unique = [...new Set(value.department_ids || [])];
        // Обычный пользователь может назначать только подразделения из своего доступа
        if (!user.can_view_all) {
            const depts = await callService.getUserDepartmentIds(user.id);
            if (unique.some((d) => !depts.includes(d))) {
                return res.status(403).json({ error: 'Нет доступа к одному из выбранных подразделений' });
            }
        }

        // Старый список нужен, чтобы определить, у кого доступ появился именно
        // сейчас, а не был раньше через другое подразделение.
        const previousDepartments = await callService.getCallDepartments(id);
        const previousIds = previousDepartments.map((d) => d.id);

        await callService.setCallDepartments(id, unique);

        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.ACCESS,
            note: 'Изменены параметры доступа к карточке',
        });

        const io = req.app.get('io');

        // Кому доступ открылся именно сейчас: пользователи добавленных
        // подразделений, которые не были привязаны к старым подразделениям
        // вызова и не видят все вызовы. Им показываем всплывающее окно и
        // проигрываем звук нового вызова.
        const addedIds = unique.filter((depId) => !previousIds.includes(depId));
        if (addedIds.length && call.status !== 'deleted') {
            const userIds = await callService.getUsersGainingCallAccess(
                addedIds,
                previousIds,
                req.user.id
            );
            emitCallAccessGranted(io, userIds, call);
        }

        emitForceRefresh(io, 'calls');
        res.json(await callService.getCallDepartments(id));
    } catch (err) {
        logger.error(`Ошибка обновления доступа вызова ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка обновления доступа' });
    }
});

// ============================================================
// GET /api/calls/:id/history — история редактирования карточки
// ============================================================
const getCallHistory = asyncHandler(async (req, res) => {
    const { id } = req.params;
    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        // Доступ к карточке проверяем так же, как в getCallById
        // (удалённый вызов доступен пользователям с правом восстановления)
        const canSeeDeletedHistory = call.status === 'deleted' && (
            callExistsPermission(req, 'calls.restore') ||
            callExistsPermission(req, 'calls.hard_delete')
        );
        if (!req.user.can_view_all && !canSeeDeletedHistory) {
            const depts = await callService.getUserDepartmentIds(req.user.id);
            const vis = await pool.query(
                `SELECT 1 FROM call_departments
                 WHERE call_id = $1 AND department_id = ANY($2) LIMIT 1`,
                [id, depts]
            );
            if (!vis.rows.length) {
                return res.status(403).json({ error: 'Нет доступа к этому вызову' });
            }
        }

        const rows = await callHistoryService.listByCall(id);
        res.json(rows);
    } catch (err) {
        logger.error(`Ошибка получения истории вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения истории вызова' });
    }
});

// ============================================================
// DELETE /api/calls/:id — удаление вызова (право calls.delete).
// После удаления пишем системное сообщение в «Общий» чат.
// ============================================================
const CALL_TZ_OFFSET_MS = 3 * 3600 * 1000;
const fmtCallCreatedAt = (ts) => {
    if (!ts) return '';
    const d = new Date(new Date(ts).getTime() + CALL_TZ_OFFSET_MS);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

// Системное сообщение в «Общий» чат об удалении вызова.
// Ошибка чата не должна ломать само удаление.
const sendCallDeletedChatMessage = async ({ io, req, call, verb }) => {
    const id = call.id;
    try {
        const generalRes = await pool.query(
            `SELECT id FROM conversations WHERE system_key = 'general' LIMIT 1`
        );
        const generalId = generalRes.rows[0]?.id;
        if (!generalId) return;

        await pool.query(
            `INSERT INTO conversation_members (conversation_id, user_id, role)
             VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
            [generalId, req.user.id]
        );

        const address = String(call.address || '').trim();
        let content = `Пользователь ${req.user.username} ${verb} вызов`;
        if (call.type) content += ` ${call.type}`;
        if (call.call_code) content += ` ${call.call_code}`;
        const created = fmtCallCreatedAt(call.created_at);
        if (created) content += `, создан ${created}`;
        if (address) content += `, (${address})`;

        const msg = await messageService.createSystemMessage({
            conversationId: generalId,
            actorId: req.user.id,
            content,
        });
        const full = await messageService.getMessageById(msg.id);
        if (io && full) io.emit('chat:message', full);
    } catch (chatErr) {
        logger.error(`Ошибка сообщения в чат при удалении вызова ${id}: ` + chatErr.message, {
            stack: chatErr.stack,
        });
    }
};

const deleteCall = asyncHandler(async (req, res) => {
    const { id } = req.params;
    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });
        if (call.status === 'deleted') {
            return res.status(400).json({ error: 'Вызов уже удалён' });
        }

        // Доступ к карточке — как в getCallById
        if (!req.user.can_view_all) {
            const depts = await callService.getUserDepartmentIds(req.user.id);
            const vis = await pool.query(
                `SELECT 1 FROM call_departments
                 WHERE call_id = $1 AND department_id = ANY($2) LIMIT 1`,
                [id, depts]
            );
            if (!vis.rows.length) {
                return res.status(403).json({ error: 'Нет доступа к этому вызову' });
            }
        }

        await callService.deleteCall(id);

        // История: вызов перемещён в удалённые (доступно восстановление)
        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.DELETED,
            note: 'Вызов удалён (перемещён в «Удалённые»)',
        });

        const io = req.app.get('io');

        // Системное сообщение в «Общий» чат — не должно ломать удаление
        await sendCallDeletedChatMessage({ io, req, call, verb: 'удалил' });

        emitForceRefresh(io, 'calls');
        res.json({ ok: true });
    } catch (err) {
        logger.error(`Ошибка удаления вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка удаления вызова' });
    }
});

// ============================================================
// DELETE /api/calls/:id/hard — безвозвратное удаление вызова
// (право calls.hard_delete). Только для вызовов из статуса «Удалён».
// Запись физически удаляется из БД, восстановление невозможно.
// ============================================================
const hardDeleteCall = asyncHandler(async (req, res) => {
    const { id } = req.params;
    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });
        if (call.status !== 'deleted') {
            return res.status(400).json({
                error: 'Безвозвратно удалить можно только вызов из раздела «Удалённые»',
            });
        }

        const deleted = await callService.hardDeleteCall(id);
        if (!deleted) {
            return res.status(404).json({ error: 'Вызов не найден или уже удалён' });
        }

        logger.info(`Вызов безвозвратно удалён: ${id}`, {
            callId: id,
            callCode: call.call_code,
            userId: req.user.id,
            username: req.user.username,
        });

        const io = req.app.get('io');

        // Системное сообщение в «Общий» чат — как при обычном удалении,
        // но с пометкой «БЕЗВОЗВРАТНО»
        await sendCallDeletedChatMessage({ io, req, call, verb: 'БЕЗВОЗВРАТНО удалил' });

        emitForceRefresh(io, 'calls');
        res.json({ ok: true });
    } catch (err) {
        logger.error(`Ошибка безвозвратного удаления вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка безвозвратного удаления вызова' });
    }
});

// ============================================================
// POST /api/calls/:id/restore — восстановление удалённого вызова
// (право calls.restore; доступ к самому вызову не требуется)
// ============================================================
const restoreCall = asyncHandler(async (req, res) => {
    const { id } = req.params;
    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });
        if (call.status !== 'deleted') {
            return res.status(400).json({ error: 'Вызов не удалён' });
        }

        const restored = await callService.restoreCall(id);
        if (!restored) return res.status(404).json({ error: 'Вызов не найден' });

        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.RESTORED,
            note: `Вызов восстановлен из удалённых (статус «${callHistoryService.STATUS_LABELS[restored.status] || restored.status}»)`,
        });

        const io = req.app.get('io');
        emitForceRefresh(io, 'calls');
        res.json(restored);
    } catch (err) {
        logger.error(`Ошибка восстановления вызова ${id}: ` + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка восстановления вызова' });
    }
});

// ============================================================
// PUT /api/calls/:id/identity — идентификатор и цвет вызова
// (право calls.edit_identity; сохраняется отдельно от полей карточки)
// ============================================================
const updateCallIdentity = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = identitySchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        // Доступ к карточке
        if (!req.user.can_view_all) {
            const depts = await callService.getUserDepartmentIds(req.user.id);
            const vis = await pool.query(
                `SELECT 1 FROM call_departments
                 WHERE call_id = $1 AND department_id = ANY($2) LIMIT 1`,
                [id, depts]
            );
            if (!vis.rows.length) {
                return res.status(403).json({ error: 'Нет доступа к этому вызову' });
            }
        }

        const updated = await callService.updateCallIdentity(id, value);

        // История: что именно изменилось
        const changes = [];
        if (call.call_code !== value.call_code) {
            changes.push(`идентификатор: «${call.call_code || ''}» → «${value.call_code}»`);
        }
        if (value.color && call.color !== value.color) {
            changes.push(`цвет: ${call.color || '—'} → ${value.color}`);
        }
        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.IDENTITY,
            note: changes.length
                ? `Изменён идентификатор вызова (${changes.join('; ')})`
                : 'Идентификатор вызова сохранён',
        });

        const io = req.app.get('io');
        emitForceRefresh(io, 'calls');
        res.json(updated);
    } catch (err) {
        logger.error(`Ошибка изменения идентификатора вызова ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка изменения идентификатора' });
    }
});

// ============================================================
// PUT /api/calls/:id/close-date — дата закрытия вызова
// (право calls.edit_close_date; менять можно только уже установленную дату,
// она проставляется автоматически при первом закрытии вызова)
// ============================================================
const updateCallCloseDate = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = closeDateSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const call = await callService.getCallById(id);
        if (!call) return res.status(404).json({ error: 'Вызов не найден' });

        if (call.status === 'deleted') {
            return res.status(400).json({ error: 'Вызов удалён. Сначала восстановите его.' });
        }

        // Доступ к карточке
        if (!req.user.can_view_all) {
            const depts = await callService.getUserDepartmentIds(req.user.id);
            const vis = await pool.query(
                `SELECT 1 FROM call_departments
                 WHERE call_id = $1 AND department_id = ANY($2) LIMIT 1`,
                [id, depts]
            );
            if (!vis.rows.length) {
                return res.status(403).json({ error: 'Нет доступа к этому вызову' });
            }
        }

        // Дата закрытия пустая → вызов ещё ни разу не закрывался, менять нельзя
        if (!call.closed_at) {
            return res.status(400).json({
                error: 'Дата закрытия вызова ещё не установлена — она проставляется автоматически при первом закрытии вызова',
            });
        }

        const raw = value.closed_at;
        if (raw === '' || raw === null) {
            return res.status(400).json({ error: 'Дату закрытия вызова нельзя очистить' });
        }
        const date = new Date(raw);
        if (Number.isNaN(date.getTime())) {
            return res.status(400).json({ error: 'Некорректная дата закрытия вызова' });
        }

        const prevClosedAt = call.closed_at;
        const updated = await callService.updateCallCloseDate(id, date.toISOString());
        if (!updated) {
            return res.status(400).json({ error: 'Не удалось изменить дату закрытия вызова' });
        }

        await callHistoryService.addEntry({
            callId: id,
            userId: req.user.id,
            username: req.user.username,
            action: callHistoryService.ACTIONS.UPDATED,
            note: `Изменена дата закрытия вызова: ${fmtCallCreatedAt(prevClosedAt) || '—'} → ${fmtCallCreatedAt(date) || '—'}`,
        });

        const io = req.app.get('io');
        emitForceRefresh(io, 'calls');
        res.json(updated);
    } catch (err) {
        logger.error(`Ошибка изменения даты закрытия вызова ${id}: ` + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: err.message || 'Ошибка изменения даты закрытия' });
    }
});

module.exports = {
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
};




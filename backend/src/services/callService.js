const pool = require('../db/pool');
const { v4: uuidv4 } = require('uuid');
const { decorateCall, NEW_CALL_CODE, DEFAULT_COLOR } = require('../utils/callIdentity');
const { CALL_RANKS, CALL_STATUSES, CALL_STATUS_DELETED } = require('../config/callEnums');
const { buildSampleWhere } = require('./callQueryBuilder');

// ============================================================
// ОБЩАЯ ЧАСТЬ SELECT
// ============================================================
const SELECT_CALL_BASE = `
  c.id, c.status, c.type, c.rank,
  c.message_received_at,
  c.department_id, d.municipality_id, c.address,
  c.object_name,
  c.localization_at, c.open_fire_eliminated_at, c.fire_eliminated_at, c.first_barrel_at,
  c.closed_at, c.description, c.created_by, c.created_at, c.updated_at,
  c.area_type,
  c.fire_category_id, c.fire_cause_id, c.fire_cause_other,
  c.not_accounted_fire, c.not_accounted_reason_id,
  c.victims_dead_total, c.victims_dead_children, c.victims_dead_data,
  c.victims_injured_total, c.victims_injured_children, c.victims_injured_data,
  c.victims_rescued_total, c.victims_rescued_children, c.victims_rescued_data,
  c.victims_evacuated_total, c.victims_evacuated_children,
  c.dtp_circumstances, c.dtp_vehicle_marks, c.dtp_work_description,
  c.fire_leaders,
  c.fire_extinguishing_means,
  c.gdzs_used, c.gdzs_units,
  c.objects,
  u.username AS creator_username,
  c.number, c.call_code, c.color,
  ct.is_false AS is_false_call,
  ct.blocks AS type_blocks,
  d.name AS department_name,
  m.name AS municipality_name,
  fc.name AS fire_category_name, fc.code AS fire_category_code,
  fca.name AS fire_cause_name,
  fna.name AS not_accounted_reason_name
`;

const FROM_CALL_BASE = `
  FROM calls c
  LEFT JOIN users u ON c.created_by = u.id
  LEFT JOIN call_types ct ON ct.name = c.type
  LEFT JOIN departments d ON c.department_id = d.id
  LEFT JOIN municipalities m ON d.municipality_id = m.id
  LEFT JOIN fire_categories fc ON c.fire_category_id = fc.id
  LEFT JOIN fire_causes fca ON c.fire_cause_id = fca.id
  LEFT JOIN fire_nonaccount_reasons fna ON c.not_accounted_reason_id = fna.id
`;

// ============================================================
// ВСПОМОГАТЕЛЬНЫЕ
// ============================================================
const getUserDepartmentIds = async (userId) => {
    const res = await pool.query(
        `SELECT department_id FROM user_departments WHERE user_id = $1`,
        [userId]
    );
    return res.rows.map((row) => row.department_id);
};

const getCallUnits = async (callId) => {
    const res = await pool.query(
        `SELECT cu.unit_id, cu.dispatch_at, cu.arrival_at, cu.canceled_at, cu.return_at, u.name AS unit_name, u.plate_number, u.department_id,
                     u.status_id, u.call_id, u.squad_number,
                     d.name AS department_name, t.short_name AS type_short_name, t.name AS type_name,
                     st.name AS unit_status_name, st.color AS unit_status_color, st.group_kind AS unit_status_group_kind
         FROM call_units cu
         LEFT JOIN units u ON cu.unit_id = u.id
         LEFT JOIN departments d ON u.department_id = d.id
         LEFT JOIN unit_types t ON u.type_id = t.id
         LEFT JOIN unit_statuses st ON u.status_id = st.id
         WHERE cu.call_id = $1
         ORDER BY d.name, u.name`,
        [callId]
    );
    return res.rows;
};

const getCallEvents = async (callId) => {
    const res = await pool.query(
        `SELECT ce.id, ce.call_id, ce.event_at, ce.text, ce.created_by, ce.created_at,
                        u.username AS author_username
         FROM call_events ce
         LEFT JOIN users u ON ce.created_by = u.id
         WHERE ce.call_id = $1
         ORDER BY ce.event_at DESC, ce.created_at DESC`,
        [callId]
    );
    return res.rows;
};

// ============================================================
// ОКРУГА: доступные пользователю (по подразделениям пользователя)
// Смотрим подразделения, к которым есть доступ, берём их округа,
// составляем список уникальных округов.
// ============================================================
const getAccessibleMunicipalities = async (userId, canViewAll) => {
    if (canViewAll) {
        const res = await pool.query(
            `SELECT m.id, m.name
             FROM municipalities m
             ORDER BY m.name`
        );
        return res.rows;
    }
    const deps = await getUserDepartmentIds(userId);
    if (!deps.length) return [];
    const res = await pool.query(
        `SELECT DISTINCT m.id, m.name
         FROM municipalities m
         JOIN departments d ON d.municipality_id = m.id
         WHERE d.id = ANY($1)
         ORDER BY m.name`,
        [deps]
    );
    return res.rows;
};

// ============================================================
// СПИСОК
// «Все статусы» показывает все вызовы, включая ошибочные.
// Фильтр по конкретному статусу — только этот статус.
// ============================================================
const getCalls = async (filters = {}, opts = {}) => {
    const conds = [];
    const params = [];
    let i = 1;

    // Видимость по привязанным подразделениям.
    // can_view_all видит все вызовы (включая без привязки), остальные — только те,
    // в привязке которых есть хотя бы одно подразделение пользователя.
    const canViewDeleted = opts.canViewDeleted ?? opts.canRestore;
    if (!opts.canViewAll && !(filters.status === CALL_STATUS_DELETED && canViewDeleted)) {
        const deptIds = opts.departmentIds || [];
        conds.push(
            `EXISTS (SELECT 1 FROM call_departments cd WHERE cd.call_id = c.id AND cd.department_id = ANY($${i++}))`
        );
        params.push(deptIds);
    }

    const status = filters.status || 'all';
    const wantDeleted = status === CALL_STATUS_DELETED;

    const pageSizes = [10, 25, 50, 100];
    const pageSize = pageSizes.includes(Number(filters.pageSize))
        ? Number(filters.pageSize)
        : 25;
    const page = Math.max(1, parseInt(filters.page, 10) || 1);

    // Удалённые вызовы доступны только пользователям с правом восстановления
    // или безвозвратного удаления.
    if (wantDeleted && !canViewDeleted) {
        return { items: [], total: 0, page, pageSize };
    }

    if (wantDeleted) {
        conds.push(`c.status = '${CALL_STATUS_DELETED}'`);
    } else if (status && status !== 'all') {
        conds.push(`c.status = $${i++}`);
        params.push(status);
    }
    // Удалённые вызовы нигде не учитываются (кроме явного фильтра «Удалён»)
    if (!wantDeleted) {
        conds.push(`c.status <> '${CALL_STATUS_DELETED}'`);
    }

    if (filters.type && filters.type !== 'all') {
        conds.push(`c.type = $${i++}`);
        params.push(filters.type);
    }
    if (filters.municipality && filters.municipality !== 'all') {
        conds.push(`d.municipality_id = $${i++}`);
        params.push(filters.municipality);
    }
    if (filters.search) {
        conds.push(
            `(c.address ILIKE $${i} OR c.description ILIKE $${i} OR c.call_code ILIKE $${i})`
        );
        params.push(`%${filters.search}%`);
        i++;
    }
    // Фильтр по дате создания (created_at) — начало дня включительно
    if (filters.created_from) {
        conds.push(`c.created_at >= $${i}::date`);
        params.push(filters.created_from);
        i++;
    }
    // Фильтр по дате создания (created_at) — вся дата включительно (< следующего дня)
    if (filters.created_to) {
        conds.push(`c.created_at < ($${i}::date + interval '1 day')`);
        params.push(filters.created_to);
        i++;
    }

    // Фильтр по времени получения сообщения (message_received_at) — диапазон по датам
    if (filters.received_from) {
        conds.push(`c.message_received_at >= $${i}::date`);
        params.push(filters.received_from);
        i++;
    }
    if (filters.received_to) {
        conds.push(`c.message_received_at < ($${i}::date + interval '1 day')`);
        params.push(filters.received_to);
        i++;
    }

    // Фильтр по дате закрытия вызова (closed_at) — диапазон по датам
    if (filters.closed_from) {
        conds.push(`c.closed_at >= $${i}::date`);
        params.push(filters.closed_from);
        i++;
    }
    if (filters.closed_to) {
        conds.push(`c.closed_at < ($${i}::date + interval '1 day')`);
        params.push(filters.closed_to);
        i++;
    }

    // Дополнительный фильтр по определению выборки (конструктор запросов).
    // Определение приходит строкой JSON (или объектом) и строится безопасным
    // построителем: поля/операторы — только из белого списка, значения — через параметры.
    if (filters.sample) {
        try {
            const definition = typeof filters.sample === 'string'
                ? JSON.parse(filters.sample)
                : filters.sample;
            const built = buildSampleWhere(definition, params.length);
            if (built) {
                conds.push(built.sql);
                params.push(...built.params);
                i += built.params.length;
            }
        } catch (_err) {
            // Некорректное определение молча игнорируем — список просто покажет всё
        }
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const offset = (page - 1) * pageSize;

    const totalRes = await pool.query(
        `SELECT count(*)::int AS total ${FROM_CALL_BASE} ${where}`,
        params
    );
    const total = totalRes.rows[0].total;

    const dataRes = await pool.query(
        `SELECT ${SELECT_CALL_BASE},
                    (SELECT count(*)::int FROM call_units cu WHERE cu.call_id = c.id)  AS units_count,
                    (SELECT count(*)::int FROM call_events ce WHERE ce.call_id = c.id) AS events_count
         ${FROM_CALL_BASE} ${where}
         ORDER BY c.created_at DESC
         LIMIT $${i} OFFSET $${i + 1}`,
        [...params, pageSize, offset]
    );

    return { items: dataRes.rows.map(decorateCall), total, page, pageSize };
};

// ============================================================
// МОНИТОРИНГ: вызовы в обработке (с техникой и ходом событий)
// ============================================================
const getMonitorCalls = async (userId, canViewAll, departmentIds = []) => {
    const conds = ["c.status = 'processing'"];
    const params = [];
    let i = 1;

    // Видимость по привязанным подразделениям (как в списке)
    if (!canViewAll) {
        if (!departmentIds.length) return [];
        conds.push(
            `EXISTS (SELECT 1 FROM call_departments cd WHERE cd.call_id = c.id AND cd.department_id = ANY($${i++}))`
        );
        params.push(departmentIds);
    }

    const where = `WHERE ${conds.join(' AND ')}`;

    const res = await pool.query(
        `SELECT ${SELECT_CALL_BASE} ${FROM_CALL_BASE} ${where}
         ORDER BY c.created_at DESC`,
        params
    );

    const calls = res.rows.map(decorateCall);
    for (const call of calls) {
        call.units = await getCallUnits(call.id);
        call.events = await getCallEvents(call.id);
    }
    return calls;
};

const getCallById = async (id) => {
    const res = await pool.query(
        `SELECT ${SELECT_CALL_BASE} ${FROM_CALL_BASE} WHERE c.id = $1`,
        [id]
    );
    if (!res.rows.length) return null;

    const call = res.rows[0];
    call.units = await getCallUnits(id);
    call.events = await getCallEvents(id);
    return decorateCall(call);
};

// ============================================================
// СОЗДАНИЕ — новый вызов: тип «Пожар», округ по умолчанию
// ============================================================
const createCall = async (userId, canViewAll, typeName = 'Пожар') => {
    const id = uuidv4();
    let departmentId = null;
    let deps = [];

    if (!canViewAll) {
        deps = await getUserDepartmentIds(userId);
        // Если доступ есть — подставляем первое доступное подразделение
        if (deps.length) departmentId = deps[0];
    }

    await pool.query(
        `INSERT INTO calls (id, status, type, department_id, created_by, message_received_at)
         VALUES ($1, 'processing', $2, $3, $4, NOW())`,
        [id, typeName || 'Пожар', departmentId, userId]
    );

    // По умолчанию привязываем подразделения, к которым есть доступ у создателя.
    // Пользователи с can_view_all вызов не привязывают ни к одному подразделению.
    if (!canViewAll && deps.length) {
        for (const depId of deps) {
            await pool.query(
                `INSERT INTO call_departments (call_id, department_id)
                 VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                [id, depId]
            );
        }
    }

    // Новому вызову сразу ставим идентификатор «НОВЫЙ ВЫЗОВ» и цвет по умолчанию.
    // Идентификатор не генерируется — его задаёт пользователь вручную.
    await pool.query(
        `UPDATE calls SET call_code = $1, color = $2 WHERE id = $3`,
        [NEW_CALL_CODE, DEFAULT_COLOR, id]
    );

    const call = await getCallById(id);
    // Подразделения, привязанные к вызову — по ним определяем, кому он виден
    // (используется для адресной рассылки события call:created).
    call.department_ids = deps;
    return call;
};

// ============================================================
// ОБНОВЛЕНИЕ ПОЛЕЙ
// ============================================================
const UPDATE_COLUMNS = [
    'type',
    'rank',
    'message_received_at',
    'department_id',
    'address',
    'object_name',
    'localization_at',
    'open_fire_eliminated_at',
    'fire_eliminated_at',
    'first_barrel_at',
    'description',
    'area_type',
    'fire_category_id',
    'fire_cause_id',
    'fire_cause_other',
    'not_accounted_fire',
    'not_accounted_reason_id',
    'victims_dead_total',
    'victims_dead_children',
    'victims_dead_data',
    'victims_injured_total',
    'victims_injured_children',
    'victims_injured_data',
    'victims_rescued_total',
    'victims_rescued_children',
    'victims_rescued_data',
    'victims_evacuated_total', 'victims_evacuated_children',
    'dtp_circumstances',
    'dtp_vehicle_marks',
    'dtp_work_description',
    'fire_leaders',
    'fire_extinguishing_means',
    'gdzs_used',
    'gdzs_units',
    'objects',
];

const updateCall = async (id, data) => {
    const fields = [];
    const params = [];
    let i = 1;

    for (const col of UPDATE_COLUMNS) {
        if (data[col] !== undefined) {
            fields.push(`${col} = $${i++}`);
            let val = data[col] === '' ? null : data[col];
            // jsonb-колонки сериализуем в JSON строку
            if (
                col.endsWith('_data') ||
                col === 'dtp_vehicle_marks' ||
                col === 'fire_leaders' ||
                col === 'fire_extinguishing_means' ||
                col === 'gdzs_units' ||
                col === 'objects'
            ) {
                val = val == null ? null : JSON.stringify(val);
            }
            params.push(val);
        }
    }

    if (!fields.length) return getCallById(id);

    fields.push(`updated_at = NOW()`);
    params.push(id);

    const res = await pool.query(
        `UPDATE calls SET ${fields.join(', ')} WHERE id = $${i} AND status <> '${CALL_STATUS_DELETED}' RETURNING id`,
        params
    );
    if (!res.rows.length) return null;
    return getCallById(id);
};

// ============================================================
// СМЕНА СТАТУСА
// ============================================================
const setCallStatus = async (id, status) => {
    // При ПЕРВОМ закрытии вызова проставляем дату закрытия (closed_at).
    // Повторные закрытия дату не меняют — она фиксируется один раз.
    const res = await pool.query(
        `UPDATE calls
         SET status = $1,
             closed_at = CASE
                 WHEN $1 = 'closed' AND closed_at IS NULL THEN NOW()
                 ELSE closed_at
             END,
             updated_at = NOW()
         WHERE id = $2 AND status <> '${CALL_STATUS_DELETED}'
         RETURNING id`,
        [status, id]
    );
    if (!res.rows.length) return null;
    return getCallById(id);
};

// ============================================================
// ДАТА ЗАКРЫТИЯ ВЫЗОВА (ручное редактирование установленной даты)
// Менять можно только уже установленную дату (право calls.edit_close_date).
// ============================================================
const updateCallCloseDate = async (id, closedAt) => {
    const res = await pool.query(
        `UPDATE calls SET closed_at = $1, updated_at = NOW()
         WHERE id = $2
           AND closed_at IS NOT NULL
           AND status <> '${CALL_STATUS_DELETED}'
         RETURNING id`,
        [closedAt, id]
    );
    if (!res.rows.length) return null;
    return getCallById(id);
};

// ============================================================
// ПРИВЛЕКАЕМАЯ ТЕХНИКА (синхронизация набора без потери данных)
// ============================================================
// ВАЖНО: строки call_units несут время выезда/прибытия/возвращения техники.
// Поэтому набор нельзя перезаписывать целиком (DELETE всех строк + INSERT):
// это обнуляло даты у техники, которая остаётся привязанной к вызову.
// Набор синхронизируем точечно:
//   • строки, которых нет в новом наборе — удаляем;
//   • отсутствующие единицы — добавляем;
//   • уже привязанные строки не трогаем — их время сохраняется.
const setCallUnits = async (callId, unitIds) => {
    const nextIds = [...new Set((unitIds || []).filter(Boolean))];
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const existingRes = await client.query(
            'SELECT unit_id FROM call_units WHERE call_id = $1',
            [callId]
        );
        const keep = new Set(nextIds);
        for (const row of existingRes.rows) {
            if (!keep.has(row.unit_id)) {
                await client.query(
                    'DELETE FROM call_units WHERE call_id = $1 AND unit_id = $2',
                    [callId, row.unit_id]
                );
            }
        }

        for (const unitId of nextIds) {
            await client.query(
                `INSERT INTO call_units (call_id, unit_id, dispatch_at)
                 VALUES ($1, $2, NOW())
                 ON CONFLICT (call_id, unit_id) DO UPDATE
                 SET dispatch_at = COALESCE(call_units.dispatch_at, NOW())`,
                [callId, unitId]
            );
        }

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
};

// ============================================================
// ХОД СОБЫТИЙ
// ============================================================
const addCallEvent = async (callId, userId, { event_at, text }) => {
    const id = uuidv4();
    const res = await pool.query(
        `INSERT INTO call_events (id, call_id, event_at, text, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [id, callId, event_at, text, userId]
    );
    return res.rows[0];
};

const updateCallEvent = async (callId, eventId, { event_at, text }) => {
    const res = await pool.query(
        `UPDATE call_events
         SET event_at = $3, text = $4
         WHERE id = $1 AND call_id = $2
         RETURNING *`,
        [eventId, callId, event_at, text]
    );
    return res.rows[0] || null;
};

const deleteCallEvent = async (callId, eventId) => {
    const res = await pool.query(
        `DELETE FROM call_events WHERE id = $1 AND call_id = $2 RETURNING id`,
        [eventId, callId]
    );
    return res.rows.length > 0;
};

// ============================================================
// ПРИВЯЗКА ПОДРАЗДЕЛЕНИЙ К ВЫЗОВУ (видимость/доступ к карточке)
// ============================================================
const getCallDepartments = async (callId) => {
    const res = await pool.query(
        `SELECT cd.department_id AS id, d.name AS name
         FROM call_departments cd
         LEFT JOIN departments d ON d.id = cd.department_id
         WHERE cd.call_id = $1
         ORDER BY d.name`,
        [callId]
    );
    return res.rows;
};

const setCallDepartments = async (callId, deptIds) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('DELETE FROM call_departments WHERE call_id = $1', [callId]);
        for (const depId of deptIds) {
            await client.query(
                `INSERT INTO call_departments (call_id, department_id)
                 VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                [callId, depId]
            );
        }
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
};

// Пользователи, у которых доступ к вызову появился именно после сохранения
// блока «Доступ»: входят в добавленные подразделения, имеют право calls.view,
// не видят все вызовы и не были привязаны к старым подразделениям вызова.
const getUsersGainingCallAccess = async (addedDeptIds, previousDeptIds, actorId) => {
    if (!addedDeptIds.length) return [];
    const res = await pool.query(
        `SELECT DISTINCT u.id
         FROM users u
         JOIN user_departments ud ON ud.user_id = u.id
         LEFT JOIN roles r ON r.code = u.role
         WHERE ud.department_id = ANY($1::uuid[])
           AND u.is_blocked = false
           AND u.can_view_all = false
           AND u.role <> 'developer'
           AND COALESCE(r.permissions, '[]'::jsonb) ? 'calls.view'
           AND NOT EXISTS (
               SELECT 1
               FROM user_departments old_ud
               WHERE old_ud.user_id = u.id
                 AND old_ud.department_id = ANY($2::uuid[])
           )
           AND ($3::uuid IS NULL OR u.id <> $3::uuid)`,
        [addedDeptIds, previousDeptIds, actorId || null]
    );
    return res.rows.map((row) => row.id);
};

// Получатели уведомления «техника привязана к вызову»:
// пользователи с доступом к подразделениям добавленной техники.
// Возвращаем и признак доступа к самому вызову — от него зависит кнопка
// «Перейти в вызов».
const getUsersForUnitAddedNotification = async (callId, departmentIds, actorId) => {
    if (!departmentIds.length) return [];
    const res = await pool.query(
        `SELECT u.id, u.can_view_all,
                u.role = 'developer' AS is_developer,
                COALESCE(r.permissions, '[]'::jsonb) ? 'calls.view' AS has_calls_view,
                COALESCE(
                    (SELECT array_agg(ud.department_id)
                     FROM user_departments ud
                     WHERE ud.user_id = u.id),
                    '{}'::uuid[]
                ) AS department_ids,
                EXISTS (
                    SELECT 1
                    FROM call_departments cd
                    JOIN user_departments cud ON cud.department_id = cd.department_id
                    WHERE cd.call_id = $1 AND cud.user_id = u.id
                ) AS can_view_call
         FROM users u
         LEFT JOIN roles r ON r.code = u.role
         WHERE u.is_blocked = false
            AND ($3::uuid IS NULL OR u.id <> $3::uuid)
            AND EXISTS (
                SELECT 1
                FROM user_departments ud
                WHERE ud.user_id = u.id
                  AND ud.department_id = ANY($2::uuid[])
            )
           AND (
               u.role = 'developer'
               OR COALESCE(r.permissions, '[]'::jsonb) ?| ARRAY['calls.view', 'units.view']::text[]
           )`,
        [callId, departmentIds, actorId || null]
    );
    return res.rows.map((row) => ({
        id: row.id,
        can_view_all: !!row.can_view_all,
        department_ids: row.department_ids || [],
        can_view_call:
            (!!row.can_view_all || !!row.can_view_call) &&
            (!!row.is_developer || !!row.has_calls_view),
    }));
};

const getUsersWithAllCallsAccess = async (actorId) => {
    const res = await pool.query(
        `SELECT DISTINCT u.id
         FROM users u
         LEFT JOIN roles r ON r.code = u.role
         WHERE u.is_blocked = false
           AND ($1::uuid IS NULL OR u.id <> $1::uuid)
           AND (
               u.role = 'developer'
               OR (
                   u.can_view_all = true
                   AND COALESCE(r.permissions, '[]'::jsonb) ? 'calls.view'
               )
           )`,
        [actorId || null]
    );
    return res.rows.map((row) => row.id);
};

// ============================================================
// УДАЛЕНИЕ ВЫЗОВА (мягкое — с возможностью восстановления)
// Вызов переводится в статус «Удалён», техника отвязывается от него,
// в deleted_from_status запоминается прежний статус для восстановления.
// ============================================================
const deleteCall = async (id) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const cur = await client.query(
            `SELECT id, status FROM calls WHERE id = $1 FOR UPDATE`,
            [id]
        );
        if (!cur.rows.length || cur.rows[0].status === CALL_STATUS_DELETED) {
            await client.query('ROLLBACK');
            return false;
        }

        await client.query(
            `UPDATE calls
             SET status = $1,
                 deleted_from_status = $2,
                 deleted_at = NOW(),
                 updated_at = NOW()
             WHERE id = $3`,
            [CALL_STATUS_DELETED, cur.rows[0].status, id]
        );

        // Отвязываем технику от удалённого вызова (как при физическом удалении:
        // FK units.call_id → ON DELETE SET NULL). Строки call_units сохраняем —
        // при восстановлении вызова привлекаемая техника вернётся.
        await client.query('UPDATE units SET call_id = NULL WHERE call_id = $1', [id]);

        await client.query('COMMIT');
        return true;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
};

// ============================================================
// ВОССТАНОВЛЕНИЕ УДАЛЁННОГО ВЫЗОВА
// Возвращает статус, который был до удаления (или «Открытый»).
// ============================================================
const restoreCall = async (id) => {
    const res = await pool.query(
        `UPDATE calls
         SET status = COALESCE(deleted_from_status, 'processing'),
             deleted_from_status = NULL,
             deleted_at = NULL,
             updated_at = NOW()
         WHERE id = $1 AND status = $2
         RETURNING id`,
        [id, CALL_STATUS_DELETED]
    );
    if (!res.rows.length) return null;
    return getCallById(id);
};

// ============================================================
// БЕЗВОЗВРАТНОЕ УДАЛЕНИЕ ВЫЗОВА
// Физически удаляет запись только из статуса «Удалён».
// Связанные call_units / call_events / call_departments / call_history
// удаляются каскадно (ON DELETE CASCADE), units.call_id обнуляется (SET NULL).
// ============================================================
const hardDeleteCall = async (id) => {
    const res = await pool.query(
        `DELETE FROM calls
         WHERE id = $1 AND status = $2
         RETURNING id`,
        [id, CALL_STATUS_DELETED]
    );
    return res.rowCount > 0;
};

// ============================================================
// ИДЕНТИФИКАТОР И ЦВЕТ ВЫЗОВА (ручное редактирование)
// ============================================================
const updateCallIdentity = async (id, { call_code, color }) => {
    const res = await pool.query(
        `UPDATE calls SET call_code = $1, color = $2, updated_at = NOW()
         WHERE id = $3 AND status <> '${CALL_STATUS_DELETED}'
         RETURNING id`,
        [call_code, color || null, id]
    );
    if (!res.rows.length) return null;
    return getCallById(id);
};

module.exports = {
    CALL_RANKS,
    CALL_STATUSES,
    CALL_STATUS_DELETED,
    getUserDepartmentIds,
    getAccessibleMunicipalities,
    getCalls,
    getMonitorCalls,
    getCallById,
    getCallUnits,
    getCallEvents,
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
    getUsersGainingCallAccess,
    getUsersForUnitAddedNotification,
    getUsersWithAllCallsAccess,
};



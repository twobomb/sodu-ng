const emitForceRefresh = (io, domains = 'all') => {
    try {
        if (io && typeof io.emit === 'function') {
            // Если передан список доменов — клиенты инвалидируют только эти ветки
            // кеша и не перезапрашивают ВСЁ (основная оптимизация глобального
            // broadcast-обновления). Без доменов — грубая очистка всех кешей.
            if (domains && domains !== 'all') {
                const list =
                    Array.isArray(domains) ? domains : [domains];
                io.emit('force_refresh', { domains: list });
            } else {
                io.emit('force_refresh');
            }
        } else {
            console.warn('emitForceRefresh: io не инициализирован');
        }
    } catch (err) {
        console.error('Ошибка отправки force_refresh:', err.message);
    }
};

/**
 * Уведомляет пользователей о создании нового вызова (для звукового сигнала).
 * Событие получают только те, у кого есть доступ к вызову:
 *  - can_view_all / developer (комната 'depts:all') — видят все вызовы;
 *  - остальные — через комнаты своих подразделений 'dept:<id>',
 *    если вызов привязан к этим подразделениям.
 * Это ровно те пользователи, которые видят вызов в списке вызовов.
 */
const emitNewCall = (io, call, { includeAll = true } = {}) => {
    try {
        if (!io || typeof io.emit !== 'function') return;

        const payload = {
            id: call?.id,
            call_code: call?.call_code,
            type: call?.type,
            status: call?.status,
        };

        const rooms = [];
        if (includeAll) rooms.push('depts:all');
        const deptIds = Array.isArray(call?.department_ids)
            ? call.department_ids
            : [];
        for (const deptId of deptIds) rooms.push(`dept:${deptId}`);
        if (!rooms.length) return;

        let target = io.to(rooms[0]);
        for (const room of rooms.slice(1)) target = target.to(room);
        target.emit('call:created', payload);
    } catch (err) {
        console.error('Ошибка отправки call:created:', err.message);
    }
};

/**
 * Уведомляет конкретных пользователей о том, что им открыли доступ к вызову.
 * Используется при сохранении блока «Доступ к вызову»: событие получают только
 * те, у кого доступ появился именно сейчас (без can_view_all и без старой
 * привязки к подразделениям вызова).
 */
const emitCallAccessGranted = (io, userIds, call) => {
    try {
        if (!io || typeof io.emit !== 'function') return;
        const recipients = [...new Set((userIds || []).filter(Boolean))];
        if (!recipients.length) return;

        const payload = {
            id: call?.id,
            call_code: call?.call_code,
            type: call?.type,
            status: call?.status,
            address: call?.address || '',
            units: (call?.units || []).map((unit) => ({
                unit_id: unit.unit_id,
                unit_name: unit.unit_name,
                plate_number: unit.plate_number,
                department_name: unit.department_name,
                squad_number: unit.squad_number,
                type_name: unit.type_name,
                type_short_name: unit.type_short_name,
            })),
        };

        for (const userId of recipients) {
            io.to(`user:${userId}`).emit('call:access_granted', payload);
        }
    } catch (err) {
        console.error('Ошибка отправки call:access_granted:', err.message);
    }
};

/**
 * Уведомляет пользователей, у которых есть доступ к подразделениям
 * добавленной техники. В payload каждому уходит только та техника,
 * чьё подразделение ему доступно, плюс признак доступа к самому вызову.
 */
const emitUnitsAdded = (io, recipients, call, units) => {
    try {
        if (!io || typeof io.emit !== 'function') return;
        if (!Array.isArray(recipients) || !recipients.length) return;
        if (!Array.isArray(units) || !units.length) return;

        const callInfo = {
            id: call?.id,
            call_code: call?.call_code,
            type: call?.type,
            address: call?.address || '',
        };

        for (const recipient of recipients) {
            const deptIds = Array.isArray(recipient.department_ids)
                ? recipient.department_ids
                : [];
            const visibleUnits = recipient.can_view_all
                ? units
                : units.filter((unit) => deptIds.includes(unit.department_id));
            if (!visibleUnits.length) continue;

            io.to(`user:${recipient.id}`).emit('call:units_added', {
                call: callInfo,
                can_view_call: !!recipient.can_view_call,
                units: visibleUnits.map((unit) => ({
                    unit_id: unit.unit_id,
                    unit_name: unit.unit_name,
                    plate_number: unit.plate_number,
                    department_name: unit.department_name,
                    squad_number: unit.squad_number,
                    type_name: unit.type_name,
                    type_short_name: unit.type_short_name,
                })),
            });
        }
    } catch (err) {
        console.error('Ошибка отправки call:units_added:', err.message);
    }
};

/**
 * Уведомление для пользователей с доступом ко всем вызовам о том, что
 * ограниченный пользователь (доступ только к своим подразделениям) создал
 * новый вызов.
 */
const emitNewCallForAllViewUsers = (io, userIds, call, departments, creatorUsername) => {
    try {
        if (!io || typeof io.emit !== 'function') return;
        const recipients = [...new Set((userIds || []).filter(Boolean))];
        if (!recipients.length) return;

        const payload = {
            id: call?.id,
            call_code: call?.call_code,
            type: call?.type,
            status: call?.status,
            address: call?.address || '',
            creator_username: creatorUsername || call?.creator_username || '',
            departments: (departments || [])
                .map((d) => (typeof d === 'string' ? d : d?.name))
                .filter(Boolean),
        };

        for (const userId of recipients) {
            io.to(`user:${userId}`).emit('call:created_limited', payload);
        }
    } catch (err) {
        console.error('Ошибка отправки call:created_limited:', err.message);
    }
};

module.exports = {
    emitForceRefresh,
    emitNewCall,
    emitCallAccessGranted,
    emitUnitsAdded,
    emitNewCallForAllViewUsers,
};
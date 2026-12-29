const pool = require('../db/pool');

// Все блоки карточки вызова, которые можно включать/выключать.
// «Общая информация» сюда не входит — она показывается всегда.
const BLOCKS = [
    { key: 'units', label: 'Привлекаемая техника МЧС', description: 'Список привлечённой техники, её статусы и время выезда/прибытия.' },
    { key: 'fire_leaders', label: 'Руководители тушения пожара', description: 'ФИО и должности РТП.' },
    { key: 'gdzs', label: 'ГДЗС', description: 'Использование ГДЗС, звенья, количество людей и время работы.' },
    { key: 'tactical', label: 'Оперативно-тактическая обстановка и объекты пожара', description: 'Ранг вызова, подача ствола, локализация и ликвидация.' },
    { key: 'means', label: 'Средства пожаротушения', description: 'Стволы, СВП и другие средства с количеством.' },
    { key: 'category', label: 'Категорирование пожара', description: 'Местность и категория пожара.' },
    { key: 'cause', label: 'Причина пожара', description: 'Причина из справочника и поле «иная причина».' },
    { key: 'nonaccount', label: 'Пожар не подлежит учёту', description: 'Признак неучёта и причина.' },
    { key: 'dtp', label: 'Характеристика ДТП', description: 'Обстоятельства ДТП, марки автомобилей и описание работ.' },
    { key: 'victims', label: 'Пострадавшие', description: 'Погибшие, травмированные, спасённые и эвакуированные.' },
    { key: 'objects', label: 'Объекты', description: 'Параметры и значения объекта.' },
    { key: 'events', label: 'Ход событий', description: 'Правая колонка с событиями вызова.' },
];

const BLOCK_KEYS = new Set(BLOCKS.map((b) => b.key));
const BASE_BLOCKS = ['units', 'objects', 'events'];

const normalizeBlocks = (value) => {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((key) => BLOCK_KEYS.has(key)))];
};

const parseType = (row) => ({
    ...row,
    blocks: normalizeBlocks(row.blocks),
    usage_count: Number(row.usage_count) || 0,
});

const getAll = async () => {
    const res = await pool.query(
        `SELECT ct.name, ct.is_system, ct.is_false, ct.blocks, ct.sort_order,
                ct.created_at, ct.updated_at,
                (SELECT count(*)::int FROM calls c WHERE c.type = ct.name) AS usage_count
         FROM call_types ct
         ORDER BY ct.sort_order ASC, ct.name ASC`
    );
    return { types: res.rows.map(parseType), blocks: BLOCKS };
};

const getByName = async (name) => {
    const res = await pool.query('SELECT * FROM call_types WHERE name = $1', [name]);
    return res.rows[0] ? parseType(res.rows[0]) : null;
};

const exists = async (name) => {
    if (!name) return false;
    const res = await pool.query('SELECT 1 FROM call_types WHERE name = $1 LIMIT 1', [name]);
    return res.rows.length > 0;
};

const nameTaken = async (name, exceptName = null) => {
    const res = await pool.query(
        `SELECT 1 FROM call_types
         WHERE lower(name) = lower($1) AND ($2::text IS NULL OR name <> $2)
         LIMIT 1`,
        [name, exceptName]
    );
    return res.rows.length > 0;
};

const create = async ({ name, blocks, is_false }) => {
    const clean = String(name || '').trim();
    if (await nameTaken(clean)) return { error: 'duplicate' };
    const next = normalizeBlocks(blocks);
    const orderRes = await pool.query('SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM call_types');
    const res = await pool.query(
        `INSERT INTO call_types (name, is_system, is_false, blocks, sort_order)
         VALUES ($1, false, $2, $3::jsonb, $4)
         RETURNING *`,
        [clean, !!is_false, JSON.stringify(next), orderRes.rows[0].n]
    );
    return parseType(res.rows[0]);
};

const replaceInSampleItems = (items, oldName, newName) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        if (item.field === 'type') {
            if (Array.isArray(item.value)) {
                item.value = item.value.map((v) => (v === oldName ? newName : v));
            } else if (item.value === oldName) {
                item.value = newName;
            }
        }
        if (Array.isArray(item.items)) {
            replaceInSampleItems(item.items, oldName, newName);
        }
    }
};

// При переименовании типа обновляем сохранённые выборки вызовов,
// чтобы их условия не перестали находить вызовы.
const renameInSamples = async (client, oldName, newName) => {
    const res = await client.query('SELECT id, definition FROM call_samples');
    for (const row of res.rows) {
        const definition = row.definition;
        if (!definition || typeof definition !== 'object') continue;
        const before = JSON.stringify(definition);
        replaceInSampleItems(definition.items, oldName, newName);
        if (JSON.stringify(definition) !== before) {
            await client.query(
                'UPDATE call_samples SET definition = $1::jsonb, updated_at = NOW() WHERE id = $2',
                [JSON.stringify(definition), row.id]
            );
        }
    }
};

const update = async (currentName, { name, blocks, is_false } = {}) => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const currentRes = await client.query(
            'SELECT * FROM call_types WHERE name = $1 FOR UPDATE',
            [currentName]
        );
        if (!currentRes.rows.length) {
            await client.query('ROLLBACK');
            return { error: 'not_found' };
        }
        const current = currentRes.rows[0];
        const nextName = name === undefined ? current.name : String(name || '').trim();

        if (!nextName) {
            await client.query('ROLLBACK');
            return { error: 'empty_name' };
        }
        if (current.is_system && nextName !== current.name) {
            await client.query('ROLLBACK');
            return { error: 'system' };
        }
        if (nextName !== current.name && await nameTaken(nextName, current.name)) {
            await client.query('ROLLBACK');
            return { error: 'duplicate' };
        }

        const nextBlocks = blocks === undefined
            ? normalizeBlocks(current.blocks)
            : normalizeBlocks(blocks);
        const nextFalse = current.is_system
            ? false
            : (is_false === undefined ? current.is_false : !!is_false);

        const updatedRes = await client.query(
            `UPDATE call_types
             SET name = $1, is_false = $2, blocks = $3::jsonb, updated_at = NOW()
             WHERE name = $4
             RETURNING *`,
            [nextName, nextFalse, JSON.stringify(nextBlocks), current.name]
        );

        if (nextName !== current.name) {
            await renameInSamples(client, current.name, nextName);
        }

        await client.query('COMMIT');
        return parseType(updatedRes.rows[0]);
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
};

const remove = async (name) => {
    const type = await getByName(name);
    if (!type) return { ok: false, reason: 'not_found' };
    if (type.is_system) return { ok: false, reason: 'system' };

    const used = await pool.query(
        'SELECT count(*)::int AS count FROM calls WHERE type = $1',
        [name]
    );
    const count = used.rows[0].count;
    if (count > 0) return { ok: false, reason: 'in_use', count };

    await pool.query('DELETE FROM call_types WHERE name = $1', [name]);
    return { ok: true };
};

const reorder = async (names) => {
    const next = [...new Set((names || []).filter(Boolean))];
    const currentRes = await pool.query('SELECT name FROM call_types');
    const current = currentRes.rows.map((row) => row.name);

    if (
        next.length !== current.length ||
        next.some((name) => !current.includes(name))
    ) {
        return { error: 'stale' };
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        for (let i = 0; i < next.length; i++) {
            await client.query(
                `UPDATE call_types
                 SET sort_order = $1, updated_at = NOW()
                 WHERE name = $2`,
                [i, next[i]]
            );
        }
        await client.query('COMMIT');
        return { ok: true };
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
};

module.exports = {
    BLOCKS,
    BASE_BLOCKS,
    getAll,
    getByName,
    exists,
    create,
    update,
    remove,
    reorder,
};

const pool = require('../db/pool');
const { DEFAULT_COLOR } = require('../utils/callIdentity');

// ============================================================
// ЦВЕТА ВЫЗОВОВ
// Системные (7 шт., is_system = true) изменить/удалить нельзя.
// Дополнительные цвета добавляют и удаляют пользователи с правом
// calls.manage_colors.
// ============================================================

// Сначала системные (в заданном порядке), затем дополнительные
const listColors = async () => {
    const res = await pool.query(
        `SELECT id, name, hex, is_system, sort_order
         FROM call_colors
         ORDER BY is_system DESC, sort_order ASC, lower(name) ASC`
    );
    return res.rows;
};

const createColor = async ({ name, hex }) => {
    const trimmedName = String(name || '').trim();
    const normHex = String(hex || '').trim().toLowerCase();

    if (!trimmedName) return { ok: false, reason: 'name_required' };
    if (!/^#[0-9a-f]{6}$/.test(normHex)) return { ok: false, reason: 'bad_hex' };

    const dupHex = await pool.query(
        'SELECT id FROM call_colors WHERE lower(hex) = $1',
        [normHex]
    );
    if (dupHex.rows.length) return { ok: false, reason: 'dup_hex' };

    const dupName = await pool.query(
        'SELECT id FROM call_colors WHERE lower(name) = lower($1)',
        [trimmedName]
    );
    if (dupName.rows.length) return { ok: false, reason: 'dup_name' };

    const orderRes = await pool.query(
        'SELECT COALESCE(MAX(sort_order), 0) + 10 AS next FROM call_colors'
    );
    const sortOrder = orderRes.rows[0].next;

    const res = await pool.query(
        `INSERT INTO call_colors (name, hex, is_system, sort_order)
         VALUES ($1, $2, false, $3)
         RETURNING id, name, hex, is_system, sort_order`,
        [trimmedName, normHex, sortOrder]
    );
    return { ok: true, color: res.rows[0] };
};

const deleteColor = async (id) => {
    const found = await pool.query(
        'SELECT id, hex, is_system FROM call_colors WHERE id = $1',
        [id]
    );
    if (!found.rows.length) return { ok: false, reason: 'not_found' };

    const color = found.rows[0];
    if (color.is_system) return { ok: false, reason: 'system' };

    // Вызовы с удаляемым цветом переводим на цвет по умолчанию
    await pool.query(
        `UPDATE calls SET color = $1, updated_at = NOW()
         WHERE lower(color) = lower($2)`,
        [DEFAULT_COLOR, color.hex]
    );

    await pool.query('DELETE FROM call_colors WHERE id = $1', [id]);
    return { ok: true };
};

module.exports = { listColors, createColor, deleteColor };

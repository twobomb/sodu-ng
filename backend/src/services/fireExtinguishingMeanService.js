const pool = require('../db/pool');
const { v4: uuidv4 } = require('uuid');

// ============================================================
// СРЕДСТВА ПОЖАРОТУШЕНИЯ
// ============================================================

const SELECT_FIELDS = `id, name, has_qty, has_text, is_system, sort_order`;

const getAll = async () => {
    const res = await pool.query(
        `SELECT ${SELECT_FIELDS} FROM fire_extinguishing_means
         ORDER BY sort_order ASC, name ASC`
    );
    return res.rows;
};

const getById = async (id) => {
    const res = await pool.query(
        `SELECT ${SELECT_FIELDS} FROM fire_extinguishing_means WHERE id = $1`,
        [id]
    );
    return res.rows[0] || null;
};

// Дубликат названия без учёта регистра (excludeId — при редактировании)
const findByName = async (name, excludeId = null) => {
    const res = await pool.query(
        `SELECT id FROM fire_extinguishing_means
         WHERE lower(name) = lower($1) AND ($2::uuid IS NULL OR id <> $2::uuid)`,
        [name, excludeId]
    );
    return res.rows[0] || null;
};

const create = async ({ name, has_qty = false, has_text = false }) => {
    if (await findByName(name)) return { error: 'duplicate' };
    const id = uuidv4();
    const res = await pool.query(
        `INSERT INTO fire_extinguishing_means (id, name, has_qty, has_text, sort_order)
         VALUES ($1, $2, $3, $4,
                 COALESCE((SELECT MAX(sort_order) + 10 FROM fire_extinguishing_means), 10))
         RETURNING ${SELECT_FIELDS}`,
        [id, name.trim(), !!has_qty, !!has_text]
    );
    return res.rows[0];
};

const update = async (id, data) => {
    const existing = await getById(id);
    if (!existing) return null;
    if (existing.is_system) return { error: 'system' };

    const name = data.name === undefined ? existing.name : data.name.trim();
    if (await findByName(name, id)) return { error: 'duplicate' };

    const res = await pool.query(
        `UPDATE fire_extinguishing_means
         SET name = $1,
             has_qty = $2,
             has_text = $3,
             updated_at = NOW()
         WHERE id = $4
         RETURNING ${SELECT_FIELDS}`,
        [
            name,
            data.has_qty === undefined ? existing.has_qty : !!data.has_qty,
            data.has_text === undefined ? existing.has_text : !!data.has_text,
            id,
        ]
    );
    return res.rows[0] || null;
};

const remove = async (id) => {
    const existing = await getById(id);
    if (!existing) return { ok: false, reason: 'not_found' };
    if (existing.is_system) return { ok: false, reason: 'system' };

    // Средство считается используемым, если оно есть в списке средств хотя бы одного вызова
    const used = await pool.query(
        `SELECT COUNT(*)::int AS n
         FROM calls c
         WHERE c.status <> 'deleted'
           AND c.fire_extinguishing_means @> jsonb_build_array(jsonb_build_object('name', $1::text))`,
        [existing.name]
    );
    if (used.rows[0].n > 0) {
        return { ok: false, reason: 'in_use', count: used.rows[0].n };
    }

    const res = await pool.query(
        'DELETE FROM fire_extinguishing_means WHERE id = $1 RETURNING id',
        [id]
    );
    if (!res.rows.length) return { ok: false, reason: 'not_found' };
    return { ok: true };
};

module.exports = { getAll, getById, create, update, remove };

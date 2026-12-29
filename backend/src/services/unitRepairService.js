const pool = require('../db/pool');

// ---------------------------------------------------------------------------
// Ремонты техники: список, добавление, редактирование, удаление.
// Дата окончания может быть пустой — ремонт ещё идёт.
// ---------------------------------------------------------------------------

const listByUnit = async (unitId) => {
    const res = await pool.query(
        `SELECT id, unit_id, started_at::text AS started_at, ended_at::text AS ended_at,
                description, created_by, created_at, updated_at
         FROM unit_repairs
         WHERE unit_id = $1
         ORDER BY started_at ASC, created_at ASC`,
        [unitId]
    );
    return res.rows;
};

const findOpen = async (unitId) => {
    const res = await pool.query(
        `SELECT id, unit_id, started_at::text AS started_at, ended_at::text AS ended_at, description
         FROM unit_repairs
         WHERE unit_id = $1 AND ended_at IS NULL
         ORDER BY started_at DESC, created_at DESC
         LIMIT 1`,
        [unitId]
    );
    return res.rows[0] || null;
};

const createRepair = async ({ unitId, startedAt, endedAt, description, createdBy }) => {
    const res = await pool.query(
        `INSERT INTO unit_repairs (unit_id, started_at, ended_at, description, created_by)
         VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3::date, $4, $5)
         RETURNING id, unit_id, started_at::text AS started_at, ended_at::text AS ended_at,
                   description, created_by, created_at, updated_at`,
        [unitId, startedAt || null, endedAt || null, description || null, createdBy || null]
    );
    return res.rows[0];
};

const updateRepair = async (id, { startedAt, endedAt, description }) => {
    const res = await pool.query(
        `UPDATE unit_repairs
         SET started_at = COALESCE($2::date, started_at),
             ended_at = $3::date,
             description = $4,
             updated_at = NOW()
         WHERE id = $1
         RETURNING id, unit_id, started_at::text AS started_at, ended_at::text AS ended_at,
                   description, created_by, created_at, updated_at`,
        [id, startedAt || null, endedAt || null, description || null]
    );
    return res.rows[0] || null;
};

const deleteRepair = async (id) => {
    const res = await pool.query(
        'DELETE FROM unit_repairs WHERE id = $1 RETURNING id',
        [id]
    );
    return res.rows[0] || null;
};

// Автоматически закрыть открытый ремонт текущей датой сервера
const closeOpenRepair = async (unitId) => {
    const res = await pool.query(
        `UPDATE unit_repairs
         SET ended_at = CURRENT_DATE, updated_at = NOW()
         WHERE unit_id = $1 AND ended_at IS NULL
         RETURNING id`,
        [unitId]
    );
    return res.rows.length > 0;
};

module.exports = {
    listByUnit,
    findOpen,
    createRepair,
    updateRepair,
    deleteRepair,
    closeOpenRepair,
};

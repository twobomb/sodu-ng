const asyncHandler = require('../utils/asyncHandler');
const Joi = require('joi');
const repairService = require('../services/unitRepairService');
const pool = require('../db/pool');

const dateField = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).allow('', null);

const createSchema = Joi.object({
    started_at: dateField.required(),
    ended_at: dateField,
    description: Joi.string().max(2000).allow('', null),
});

const updateSchema = Joi.object({
    started_at: dateField,
    ended_at: dateField,
    description: Joi.string().max(2000).allow('', null),
});

// GET /api/units/:id/repairs
const listRepairs = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const unit = await pool.query('SELECT id FROM units WHERE id = $1', [id]);
    if (!unit.rows.length) return res.status(404).json({ error: 'Техника не найдена' });
    res.json(await repairService.listByUnit(id));
});

// POST /api/units/:id/repairs
const createRepair = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { error, value } = createSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    const unit = await pool.query('SELECT id FROM units WHERE id = $1', [id]);
    if (!unit.rows.length) return res.status(404).json({ error: 'Техника не найдена' });

    try {
        const row = await repairService.createRepair({
            unitId: id,
            startedAt: value.started_at,
            endedAt: value.ended_at || null,
            description: value.description || null,
            createdBy: req.user.id,
        });
        res.status(201).json(row);
    } catch (err) {
        if (err.code === '23514') {
            return res.status(400).json({ error: 'Дата окончания не может быть раньше даты начала' });
        }
        throw err;
    }
});

// PUT /api/units/repairs/:repairId
const updateRepair = asyncHandler(async (req, res) => {
    const { repairId } = req.params;
    const { error, value } = updateSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const row = await repairService.updateRepair(repairId, {
            startedAt: value.started_at || null,
            endedAt: value.ended_at || null,
            description: value.description || null,
        });
        if (!row) return res.status(404).json({ error: 'Ремонт не найден' });
        res.json(row);
    } catch (err) {
        if (err.code === '23514') {
            return res.status(400).json({ error: 'Дата окончания не может быть раньше даты начала' });
        }
        throw err;
    }
});

// DELETE /api/units/repairs/:repairId
const deleteRepair = asyncHandler(async (req, res) => {
    const row = await repairService.deleteRepair(req.params.repairId);
    if (!row) return res.status(404).json({ error: 'Ремонт не найден' });
    res.json({ ok: true });
});

module.exports = { listRepairs, createRepair, updateRepair, deleteRepair };

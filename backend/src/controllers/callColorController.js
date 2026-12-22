const Joi = require('joi');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');
const callColorService = require('../services/callColorService');

const createSchema = Joi.object({
    name: Joi.string().trim().min(1).max(50).required(),
    hex: Joi.string().pattern(/^#[0-9a-fA-F]{6}$/).required(),
});

const REASON_MESSAGES = {
    name_required: 'Укажите название цвета',
    bad_hex: 'Цвет должен быть в формате #RRGGBB',
    dup_hex: 'Такой цвет уже есть в списке',
    dup_name: 'Цвет с таким названием уже есть',
};

// GET /api/call-colors — список цветов (системные + дополнительные)
const list = asyncHandler(async (_req, res) => {
    res.json(await callColorService.listColors());
});

// POST /api/call-colors — добавить дополнительный цвет (calls.manage_colors)
const create = asyncHandler(async (req, res) => {
    const { error, value } = createSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const result = await callColorService.createColor(value);
        if (!result.ok) {
            return res.status(400).json({
                error: REASON_MESSAGES[result.reason] || 'Не удалось добавить цвет',
            });
        }
        res.status(201).json(result.color);
    } catch (err) {
        logger.error('Ошибка добавления цвета вызова: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка добавления цвета' });
    }
});

// DELETE /api/call-colors/:id — удалить дополнительный цвет (calls.manage_colors)
const remove = asyncHandler(async (req, res) => {
    try {
        const result = await callColorService.deleteColor(req.params.id);
        if (!result.ok) {
            if (result.reason === 'not_found') {
                return res.status(404).json({ error: 'Цвет не найден' });
            }
            if (result.reason === 'system') {
                return res.status(400).json({ error: 'Системный цвет изменить или удалить нельзя' });
            }
            return res.status(400).json({ error: 'Не удалось удалить цвет' });
        }
        res.json({ ok: true });
    } catch (err) {
        logger.error('Ошибка удаления цвета вызова: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка удаления цвета' });
    }
});

module.exports = { list, create, remove };

const fireExtinguishingMeanService = require('../services/fireExtinguishingMeanService');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');
const { emitForceRefresh } = require('../utils/socketEvents');
const Joi = require('joi');

const schema = Joi.object({
    name: Joi.string().trim().min(2).max(200).required(),
    has_qty: Joi.boolean().default(false),
    has_text: Joi.boolean().default(false),
});

const updateSchema = Joi.object({
    name: Joi.string().trim().min(2).max(200),
    has_qty: Joi.boolean(),
    has_text: Joi.boolean(),
});

const getAll = asyncHandler(async (req, res) => {
    try {
        res.json(await fireExtinguishingMeanService.getAll());
    } catch (err) {
        logger.error('Ошибка получения средств пожаротушения: ' + err.message, { stack: err.stack });
        res.status(500).json({ error: 'Ошибка получения средств пожаротушения' });
    }
});

const getById = asyncHandler(async (req, res) => {
    try {
        const item = await fireExtinguishingMeanService.getById(req.params.id);
        if (!item) return res.status(404).json({ error: 'Средство не найдено' });
        res.json(item);
    } catch (err) {
        logger.error('Ошибка получения средства пожаротушения: ' + err.message, { stack: err.stack });
        res.status(500).json({ error: 'Ошибка получения средства' });
    }
});

const create = asyncHandler(async (req, res) => {
    const { error, value } = schema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    try {
        const created = await fireExtinguishingMeanService.create(value);
        if (created && created.error === 'duplicate') {
            return res.status(400).json({ error: 'Средство с таким названием уже есть в справочнике' });
        }
        emitForceRefresh(req.app.get('io'), 'fire-extinguishing-means');
        res.status(201).json(created);
    } catch (err) {
        logger.error('Ошибка создания средства пожаротушения: ' + err.message, {
            stack: err.stack,
            body: req.body,
        });
        res.status(500).json({ error: 'Ошибка создания средства' });
    }
});

const update = asyncHandler(async (req, res) => {
    const { error, value } = updateSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    try {
        const updated = await fireExtinguishingMeanService.update(req.params.id, value);
        if (updated && updated.error === 'system') {
            return res.status(400).json({ error: 'Системное средство «Иные» нельзя редактировать' });
        }
        if (updated && updated.error === 'duplicate') {
            return res.status(400).json({ error: 'Средство с таким названием уже есть в справочнике' });
        }
        if (!updated) return res.status(404).json({ error: 'Средство не найдено' });
        emitForceRefresh(req.app.get('io'), 'fire-extinguishing-means');
        res.json(updated);
    } catch (err) {
        logger.error('Ошибка обновления средства пожаротушения: ' + err.message, {
            stack: err.stack,
            body: req.body,
        });
        res.status(500).json({ error: 'Ошибка обновления средства' });
    }
});

const remove = asyncHandler(async (req, res) => {
    try {
        const result = await fireExtinguishingMeanService.remove(req.params.id);
        if (!result.ok) {
            const messages = {
                not_found: 'Средство не найдено',
                system: 'Системное средство «Иные» нельзя удалить',
                in_use: `Средство используется в вызовах (${result.count}) — сначала уберите его из карточек`,
            };
            const status = result.reason === 'not_found' ? 404 : 400;
            return res.status(status).json({ error: messages[result.reason] });
        }
        emitForceRefresh(req.app.get('io'), 'fire-extinguishing-means');
        res.json({ message: 'Средство удалено' });
    } catch (err) {
        logger.error('Ошибка удаления средства пожаротушения: ' + err.message, { stack: err.stack });
        res.status(500).json({ error: 'Ошибка удаления средства' });
    }
});

module.exports = { getAll, getById, create, update, remove };

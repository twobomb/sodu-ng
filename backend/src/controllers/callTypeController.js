const Joi = require('joi');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');
const callTypeService = require('../services/callTypeService');
const { emitForceRefresh } = require('../utils/socketEvents');

const createSchema = Joi.object({
    name: Joi.string().trim().min(1).max(300).required(),
    blocks: Joi.array().items(Joi.string()).default([]),
    is_false: Joi.boolean().default(false),
});

const updateSchema = Joi.object({
    name: Joi.string().trim().min(1).max(300),
    blocks: Joi.array().items(Joi.string()),
    is_false: Joi.boolean(),
}).min(1);

const errorMessage = (result) => {
    switch (result.error) {
        case 'duplicate':
            return 'Тип вызова с таким названием уже существует';
        case 'system':
            return 'Системный тип «Пожар» нельзя переименовать';
        case 'empty_name':
            return 'Укажите название типа вызова';
        case 'not_found':
            return 'Тип вызова не найден';
        default:
            return 'Ошибка справочника типов вызова';
    }
};

const getAll = asyncHandler(async (_req, res) => {
    res.json(await callTypeService.getAll());
});

const create = asyncHandler(async (req, res) => {
    const { error, value } = createSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    const result = await callTypeService.create(value);
    if (result?.error) {
        const status = result.error === 'duplicate' ? 409 : 400;
        return res.status(status).json({ error: errorMessage(result) });
    }

    emitForceRefresh(req.app.get('io'), ['call-types', 'calls']);
    res.status(201).json(result);
});

const update = asyncHandler(async (req, res) => {
    const { error, value } = updateSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const result = await callTypeService.update(req.params.name, value);
        if (result?.error) {
            const status = result.error === 'not_found'
                ? 404
                : result.error === 'duplicate' ? 409 : 400;
            return res.status(status).json({ error: errorMessage(result) });
        }

        emitForceRefresh(req.app.get('io'), ['call-types', 'calls']);
        res.json(result);
    } catch (err) {
        logger.error(`Ошибка изменения типа вызова ${req.params.name}: ${err.message}`, {
            stack: err.stack,
            body: req.body,
        });
        res.status(500).json({ error: 'Ошибка изменения типа вызова' });
    }
});

const remove = asyncHandler(async (req, res) => {
    try {
        const result = await callTypeService.remove(req.params.name);
        if (!result.ok) {
            const messages = {
                not_found: 'Тип вызова не найден',
                system: 'Системный тип «Пожар» нельзя удалить',
                in_use: `Тип используется в вызовах: ${result.count}. Сначала смените тип у этих вызовов.`,
            };
            return res.status(result.reason === 'not_found' ? 404 : 400).json({
                error: messages[result.reason] || 'Ошибка удаления типа вызова',
            });
        }

        emitForceRefresh(req.app.get('io'), ['call-types', 'calls']);
        res.json({ ok: true });
    } catch (err) {
        logger.error(`Ошибка удаления типа вызова ${req.params.name}: ${err.message}`, {
            stack: err.stack,
        });
        res.status(500).json({ error: 'Ошибка удаления типа вызова' });
    }
});

const reorder = asyncHandler(async (req, res) => {
    const { error, value } = Joi.object({
        names: Joi.array().items(Joi.string().trim().min(1)).min(1).required(),
    }).validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    try {
        const result = await callTypeService.reorder(value.names);
        if (result?.error === 'stale') {
            return res.status(409).json({
                error: 'Список типов изменился. Обновите страницу и повторите сортировку.',
            });
        }
        emitForceRefresh(req.app.get('io'), 'call-types');
        res.json(await callTypeService.getAll());
    } catch (err) {
        logger.error(`Ошибка сортировки типов вызова: ${err.message}`, {
            stack: err.stack,
        });
        res.status(500).json({ error: 'Ошибка сортировки типов вызова' });
    }
});

module.exports = { getAll, create, update, remove, reorder };

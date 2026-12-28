const rtpReportService = require('../services/rtpReportService');
const asyncHandler = require('../utils/asyncHandler');
const logger = require('../utils/logger');
const Joi = require('joi');

const periodSchema = Joi.object({
    date_from: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
    date_to: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
    // Пустой массив = все подразделения, доступные пользователю
    department_ids: Joi.array().items(Joi.string().uuid()).default([]),
});

const parsePeriod = (body) => {
    const { error, value } = periodSchema.validate(body);
    if (error) return { error: error.details[0].message };
    if (value.date_to < value.date_from) {
        return { error: 'Дата «по» не может быть раньше даты «с»' };
    }
    return { value };
};

// GET /api/rtp-report/departments — подразделения для фильтра (доступные пользователю)
const getDepartments = asyncHandler(async (req, res) => {
    try {
        const rows = await rtpReportService.getAccessibleDepartments(req.user);
        res.json(rows);
    } catch (err) {
        logger.error('Ошибка получения подразделений для отчёта РТП: ' + err.message, {
            stack: err.stack,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка получения подразделений' });
    }
});

// POST /api/rtp-report/preview — предпросмотр отчёта
const preview = asyncHandler(async (req, res) => {
    const parsed = parsePeriod(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    try {
        const report = await rtpReportService.computeReport(parsed.value, req.user);
        res.json(report);
    } catch (err) {
        logger.error('Ошибка построения отчёта РТП: ' + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка построения отчёта' });
    }
});

// POST /api/rtp-report/export — выгрузка отчёта в Excel
const exportFile = asyncHandler(async (req, res) => {
    const parsed = parsePeriod(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    try {
        const { buffer, filename } = await rtpReportService.exportReport(parsed.value, req.user);
        res.json({ filename, base64: buffer.toString('base64') });
    } catch (err) {
        logger.error('Ошибка выгрузки отчёта РТП: ' + err.message, {
            stack: err.stack,
            body: req.body,
            user: req.user?.id,
        });
        res.status(500).json({ error: 'Ошибка выгрузки отчёта' });
    }
});

module.exports = { getDepartments, preview, exportFile };

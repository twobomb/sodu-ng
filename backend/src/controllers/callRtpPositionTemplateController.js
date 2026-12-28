const asyncHandler = require('../utils/asyncHandler');
const Joi = require('joi');
const templateService = require('../services/callRtpPositionTemplateService');

const createTemplateSchema = Joi.object({
    name: Joi.string().min(1).max(300).required(),
    scope: Joi.string().valid('personal', 'global').default('personal'),
});

// Есть ли право управлять общими должностями РТП (developer — всегда).
const canManageGlobal = (user) =>
    user.role === 'developer' ||
    (user.permissions || []).includes('calls.manage_rtp_positions');

// GET /api/calls/rtp-position-templates — список общих + личных значений пользователя
const getRtpPositionTemplates = asyncHandler(async (req, res) => {
    const rows = await templateService.listForUser(req.user.id);
    res.json(rows);
});

// POST /api/calls/rtp-position-templates — добавить должность (личную или общую)
const createRtpPositionTemplate = asyncHandler(async (req, res) => {
    const { error, value } = createTemplateSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    if (value.scope === 'global' && !canManageGlobal(req.user)) {
        return res.status(403).json({
            error: 'Недостаточно прав: добавление общих должностей доступно пользователям с правом «Справочник должностей РТП»',
        });
    }

    const { existed, template } = await templateService.createTemplate({
        name: value.name.trim(),
        scope: value.scope,
        createdBy: req.user.id,
    });
    res.status(existed ? 200 : 201).json(template);
});

// DELETE /api/calls/rtp-position-templates/:templateId — удалить должность
const deleteRtpPositionTemplate = asyncHandler(async (req, res) => {
    const { templateId } = req.params;
    if (!templateId) {
        return res.status(400).json({ error: 'Отсутствует id значения' });
    }

    const result = await templateService.deleteTemplate(
        templateId,
        req.user.id,
        canManageGlobal(req.user)
    );
    if (result.forbidden) {
        return res.status(403).json({ error: 'Недостаточно прав для удаления этого значения' });
    }
    res.json({ ok: true });
});

module.exports = {
    getRtpPositionTemplates,
    createRtpPositionTemplate,
    deleteRtpPositionTemplate,
};

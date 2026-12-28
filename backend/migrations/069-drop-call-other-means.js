/* eslint-disable no-undef */
// ============================================================
// Блок «Привлечённые технические средства других ведомств» больше
// не используется — удаляем колонку calls.involved_other_means.
// ============================================================

exports.up = (pgm) => {
    pgm.dropColumns('calls', ['involved_other_means']);
};

exports.down = (pgm) => {
    pgm.addColumns('calls', {
        involved_other_means: {
            type: 'jsonb',
            notNull: true,
            default: pgm.func("'[]'::jsonb"),
        },
    });
};
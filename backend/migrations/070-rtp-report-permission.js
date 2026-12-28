/* eslint-disable no-undef */
// ============================================================
// Отчёт «Расчёт количества РТП»: право на раздел.
// Назначается ролям admin и dispatcher (как «Выгрузка журнала вызовов»).
// ============================================================

exports.up = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["rtp_report.view"]'::jsonb
        WHERE code IN ('admin', 'dispatcher')
          AND NOT permissions ? 'rtp_report.view';
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p <> 'rtp_report.view'
        ), '[]'::jsonb)
        WHERE permissions ? 'rtp_report.view';
    `);
};

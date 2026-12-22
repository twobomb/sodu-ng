/* eslint-disable no-undef */
// ============================================================
// Дата закрытия вызова (calls.closed_at).
//  • Проставляется автоматически при ПЕРВОМ закрытии вызова.
//  • Если поле пустое (вызов ещё ни разу не закрывался) — его нельзя
//    редактировать вручную.
//  • Редактировать установленную дату может только пользователь
//    с правом calls.edit_close_date (по умолчанию — только admin).
// ============================================================

exports.up = (pgm) => {
    pgm.addColumns('calls', {
        closed_at: { type: 'timestamp with time zone' },
    });
    pgm.createIndex('calls', 'closed_at');

    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.edit_close_date"]'::jsonb
        WHERE code = 'admin'
          AND NOT (permissions ? 'calls.edit_close_date');
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p <> 'calls.edit_close_date'
        ), '[]'::jsonb) WHERE permissions ? 'calls.edit_close_date';
    `);
    pgm.dropIndex('calls', 'closed_at');
    pgm.dropColumns('calls', ['closed_at']);
};

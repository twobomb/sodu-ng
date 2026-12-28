/* eslint-disable no-undef */
// ============================================================
// Новые права по вызовам:
//   • calls.edit_set_times — повторное изменение уже установленного
//     времени (поля карточки и времена техники);
//   • calls.close — перевод вызова в статус «Закрыт».
// По умолчанию выдаются только роли «Администратор».
// ============================================================

exports.up = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.edit_set_times"]'::jsonb
        WHERE code = 'admin'
          AND NOT permissions ? 'calls.edit_set_times';
    `);
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.close"]'::jsonb
        WHERE code = 'admin'
          AND NOT permissions ? 'calls.close';
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p NOT IN ('calls.edit_set_times', 'calls.close')
        ), '[]'::jsonb)
        WHERE permissions ?| ARRAY['calls.edit_set_times', 'calls.close'];
    `);
};

/* eslint-disable no-undef */
// Право на управление справочником типов вызова.
// По умолчанию выдаётся только роли «Администратор».
exports.up = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.manage_types"]'::jsonb
        WHERE code = 'admin'
          AND NOT (permissions ? 'calls.manage_types');
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = (
            SELECT COALESCE(jsonb_agg(p), '[]'::jsonb)
            FROM jsonb_array_elements_text(permissions) p
            WHERE p <> 'calls.manage_types'
        )
        WHERE permissions ? 'calls.manage_types';
    `);
};

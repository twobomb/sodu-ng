/* eslint-disable no-undef */
// ============================================================
// Право на редактирование идентификатора вызова (calls.edit_identity).
// По умолчанию — только у роли admin.
// ============================================================

exports.up = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.edit_identity"]'::jsonb
        WHERE code = 'admin'
          AND NOT (permissions ? 'calls.edit_identity');
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p <> 'calls.edit_identity'
        ), '[]'::jsonb)
        WHERE permissions ? 'calls.edit_identity';
    `);
};

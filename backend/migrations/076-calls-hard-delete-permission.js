/* eslint-disable no-undef */
// ============================================================
// Право на безвозвратное удаление вызовов из раздела «Удалённые».
// Запись физически удаляется из БД, восстановление невозможно.
// По умолчанию выдаётся только роли «Администратор».
// ============================================================
exports.up = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.hard_delete"]'::jsonb
        WHERE code = 'admin'
          AND NOT (permissions ? 'calls.hard_delete');
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = (
            SELECT COALESCE(jsonb_agg(p), '[]'::jsonb)
            FROM jsonb_array_elements_text(permissions) p
            WHERE p <> 'calls.hard_delete'
        )
        WHERE permissions ? 'calls.hard_delete';
    `);
};

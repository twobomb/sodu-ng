/* eslint-disable no-undef */
// ============================================================
// Новое право по вызовам:
//   • calls.remove_units — удаление привлечённой техники из вызова.
// По умолчанию выдаётся только роли «Администратор»; у «Диспетчера»
// право остаётся отключённым (его можно включить вручную в ролях).
// ============================================================

exports.up = (pgm) => {
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.remove_units"]'::jsonb
        WHERE code = 'admin'
          AND NOT permissions ? 'calls.remove_units';
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p NOT IN ('calls.remove_units')
        ), '[]'::jsonb)
        WHERE permissions ? 'calls.remove_units';
    `);
};
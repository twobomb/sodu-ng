/* eslint-disable no-undef */
// ============================================================
// «Мягкое» удаление вызовов (с возможностью восстановления).
//  • calls.deleted_at          — когда вызов удалён
//  • calls.deleted_from_status — статус до удаления (вернётся при восстановлении)
//  • статус calls.status = 'deleted' («Удалён»)
//  • право calls.restore — восстановление удалённых вызовов
// ============================================================

exports.up = (pgm) => {
    pgm.addColumns('calls', {
        deleted_at: { type: 'timestamp with time zone' },
        deleted_from_status: { type: 'text' },
    });

    pgm.dropConstraint('calls', 'calls_status_check', { ifExists: true });
    pgm.addConstraint('calls', 'calls_status_check', {
        check: "status IN ('processing', 'closed', 'report_preparation', 'deleted')",
    });

    // Право на восстановление удалённых вызовов — по умолчанию только admin
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.restore"]'::jsonb
        WHERE code = 'admin'
          AND NOT (permissions ? 'calls.restore');
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p <> 'calls.restore'
        ), '[]'::jsonb) WHERE permissions ? 'calls.restore';
    `);
    pgm.sql(`DELETE FROM calls WHERE status = 'deleted';`);
    pgm.dropConstraint('calls', 'calls_status_check', { ifExists: true });
    pgm.addConstraint('calls', 'calls_status_check', {
        check: "status IN ('processing', 'closed', 'report_preparation')",
    });
    pgm.dropColumns('calls', ['deleted_at', 'deleted_from_status']);
};

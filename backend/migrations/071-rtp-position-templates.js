/* eslint-disable no-undef */
// ============================================================
// Справочник должностей РТП (как справочник значений поля «Объект»):
//   • global   — видят все; добавлять/удалять может только пользователь
//                с правом calls.manage_rtp_positions;
//   • personal — видит и удаляет только создатель (created_by).
// Предустановленные общие значения: «Начальник караула», «Командир отделения».
// ============================================================

exports.up = (pgm) => {
    pgm.createTable('call_rtp_position_templates', {
        id: {
            type: 'uuid',
            primaryKey: true,
            default: pgm.func('gen_random_uuid()'),
        },
        name: { type: 'text', notNull: true },
        scope: {
            type: 'text',
            notNull: true,
            default: 'personal',
        },
        created_by: {
            type: 'uuid',
            references: 'users(id)',
            onDelete: 'CASCADE',
        },
        created_at: {
            type: 'timestamp with time zone',
            default: pgm.func('now()'),
            notNull: true,
        },
    });

    pgm.addConstraint(
        'call_rtp_position_templates',
        'call_rtp_position_templates_scope_check',
        { check: "scope IN ('personal', 'global')" }
    );

    pgm.createIndex('call_rtp_position_templates', ['scope', 'created_by', 'created_at']);

    pgm.sql(`
        INSERT INTO call_rtp_position_templates (name, scope) VALUES
        ('Начальник караула', 'global'),
        ('Командир отделения', 'global');
    `);

    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.manage_rtp_positions"]'::jsonb
        WHERE code IN ('admin', 'dispatcher')
          AND NOT permissions ? 'calls.manage_rtp_positions';
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p <> 'calls.manage_rtp_positions'
        ), '[]'::jsonb)
        WHERE permissions ? 'calls.manage_rtp_positions';
    `);
    pgm.dropTable('call_rtp_position_templates');
};

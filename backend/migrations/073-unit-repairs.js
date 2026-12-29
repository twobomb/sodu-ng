/* eslint-disable no-undef */
// ============================================================
// Ремонты техники.
//  • unit_repairs — список ремонтов: дата начала, дата окончания (может быть
//    пустой, пока ремонт идёт) и описание;
//  • units.repairs_add    — добавление ремонтов (по умолчанию admin+dispatcher);
//  • units.repairs_manage — редактирование и удаление ремонтов (по умолчанию admin).
// ============================================================

exports.up = (pgm) => {
    pgm.createTable('unit_repairs', {
        id: {
            type: 'uuid',
            primaryKey: true,
            default: pgm.func('gen_random_uuid()'),
        },
        unit_id: {
            type: 'uuid',
            notNull: true,
            references: 'units(id)',
            onDelete: 'CASCADE',
        },
        started_at: {
            type: 'date',
            notNull: true,
            default: pgm.func('CURRENT_DATE'),
        },
        ended_at: { type: 'date' },
        description: { type: 'text' },
        created_by: {
            type: 'uuid',
            references: 'users(id)',
            onDelete: 'SET NULL',
        },
        created_at: {
            type: 'timestamp with time zone',
            default: pgm.func('now()'),
            notNull: true,
        },
        updated_at: {
            type: 'timestamp with time zone',
            default: pgm.func('now()'),
            notNull: true,
        },
    });

    pgm.addConstraint('unit_repairs', 'unit_repairs_dates_check', {
        check: 'ended_at IS NULL OR ended_at >= started_at',
    });

    pgm.createIndex('unit_repairs', ['unit_id', 'started_at']);

    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["units.repairs_add", "units.repairs_manage"]'::jsonb
        WHERE code = 'admin'
          AND NOT (permissions ? 'units.repairs_add' AND permissions ? 'units.repairs_manage');
    `);
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["units.repairs_add"]'::jsonb
        WHERE code = 'dispatcher'
          AND NOT permissions ? 'units.repairs_add';
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p NOT IN ('units.repairs_add', 'units.repairs_manage')
        ), '[]'::jsonb)
        WHERE permissions ?| ARRAY['units.repairs_add', 'units.repairs_manage'];
    `);
    pgm.dropTable('unit_repairs');
};

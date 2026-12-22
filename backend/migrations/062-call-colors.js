/* eslint-disable no-undef */
// ============================================================
// Цвета вызовов.
//  • Таблица call_colors: 7 системных цветов (нельзя изменить/удалить)
//    + дополнительные цвета, которые добавляют/удаляют пользователи.
//  • Право calls.manage_colors — управление дополнительными цветами
//    (по умолчанию только у роли admin).
// ============================================================

exports.up = (pgm) => {
    pgm.createTable('call_colors', {
        id: {
            type: 'uuid',
            primaryKey: true,
            default: pgm.func('gen_random_uuid()'),
        },
        name: { type: 'text', notNull: true },
        hex: { type: 'text', notNull: true },
        is_system: { type: 'boolean', notNull: true, default: false },
        sort_order: { type: 'integer', notNull: true, default: 0 },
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

    // Цвет и название уникальны без учёта регистра
    pgm.sql(`CREATE UNIQUE INDEX call_colors_hex_unique ON call_colors (lower(hex));`);
    pgm.sql(`CREATE UNIQUE INDEX call_colors_name_unique ON call_colors (lower(name));`);

    // 7 системных цветов
    pgm.sql(`
        INSERT INTO call_colors (name, hex, is_system, sort_order) VALUES
          ('Красный',    '#e42525', true, 10),
          ('Оранжевый',  '#f97316', true, 20),
          ('Жёлтый',     '#eab308', true, 30),
          ('Зелёный',    '#16a34a', true, 40),
          ('Голубой',    '#0891b2', true, 50),
          ('Синий',      '#2563eb', true, 60),
          ('Фиолетовый', '#9333ea', true, 70);
    `);

    // Право на управление дополнительными цветами — по умолчанию только admin
    pgm.sql(`
        UPDATE roles
        SET permissions = permissions || '["calls.manage_colors"]'::jsonb
        WHERE code = 'admin'
          AND NOT (permissions ? 'calls.manage_colors');
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        UPDATE roles SET permissions = COALESCE((
            SELECT jsonb_agg(p) FROM jsonb_array_elements_text(permissions) p
            WHERE p <> 'calls.manage_colors'
        ), '[]'::jsonb) WHERE permissions ? 'calls.manage_colors';
    `);
    pgm.dropTable('call_colors');
};

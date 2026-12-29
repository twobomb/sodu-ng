/* eslint-disable no-undef */
// ============================================================
// Справочник типов вызова.
//
// До этой миграции типы были захардкожены в коде. Теперь:
//  - call_types.name       — тип вызова (используется в calls.type);
//  - is_system             — системный тип («Пожар»): нельзя удалить/переименовать;
//  - is_false              — тип считается ложным вызовом;
//  - blocks                — какие блоки карточки показывать;
//  - sort_order            — порядок в выпадающих списках и отчётах.
//
// Для существующих вызовов сохраняем ровно те блоки, которые отображались
// до миграции. calls.type связываем с call_types.name через FK ON UPDATE
// CASCADE — переименование типа автоматически обновит все вызовы.
// ============================================================

const BASE_BLOCKS = ['units', 'objects', 'events'];
const FIRE_BLOCKS = [
    ...BASE_BLOCKS,
    'fire_leaders',
    'gdzs',
    'tactical',
    'means',
    'category',
    'cause',
    'nonaccount',
    'victims',
];
const DTP_BLOCKS = ['units', 'dtp', 'victims', 'objects', 'events'];

const TYPES = [
    { name: 'Пожар', is_system: true, is_false: false, blocks: FIRE_BLOCKS, sort_order: 0 },
    { name: 'АПС', is_system: false, is_false: false, blocks: FIRE_BLOCKS, sort_order: 1 },
    { name: 'АСР', is_system: false, is_false: false, blocks: BASE_BLOCKS, sort_order: 2 },
    { name: 'ДТП', is_system: false, is_false: false, blocks: DTP_BLOCKS, sort_order: 3 },
    { name: 'Помощь', is_system: false, is_false: false, blocks: BASE_BLOCKS, sort_order: 4 },
    { name: 'ЛОХ', is_system: false, is_false: false, blocks: FIRE_BLOCKS, sort_order: 5 },
    { name: 'Ложное сообщение', is_system: false, is_false: true, blocks: FIRE_BLOCKS, sort_order: 6 },
    { name: 'Ложное срабатывание АПС', is_system: false, is_false: true, blocks: FIRE_BLOCKS, sort_order: 7 },
    { name: 'ПСП', is_system: false, is_false: false, blocks: BASE_BLOCKS, sort_order: 8 },
    { name: 'ПТУ', is_system: false, is_false: false, blocks: FIRE_BLOCKS, sort_order: 9 },
    { name: 'Хоз. Работы', is_system: false, is_false: false, blocks: BASE_BLOCKS, sort_order: 10 },
];

exports.up = (pgm) => {
    pgm.createTable('call_types', {
        name: { type: 'text', primaryKey: true },
        is_system: { type: 'boolean', notNull: true, default: false },
        is_false: { type: 'boolean', notNull: true, default: false },
        blocks: { type: 'jsonb', notNull: true, default: '[]' },
        sort_order: { type: 'integer', notNull: true, default: 0 },
        created_at: { type: 'timestamp with time zone', default: pgm.func('now()'), notNull: true },
        updated_at: { type: 'timestamp with time zone', default: pgm.func('now()'), notNull: true },
    });

    for (const type of TYPES) {
        pgm.sql(`
            INSERT INTO call_types (name, is_system, is_false, blocks, sort_order)
            VALUES (
                '${type.name.replace(/'/g, "''")}',
                ${type.is_system},
                ${type.is_false},
                '${JSON.stringify(type.blocks)}'::jsonb,
                ${type.sort_order}
            )
            ON CONFLICT (name) DO NOTHING;
        `);
    }

    // Неизвестные ранее значения из старых вызовов тоже должны существовать,
    // иначе нельзя включить внешний ключ. Им даём базовый набор блоков.
    pgm.sql(`
        INSERT INTO call_types (name, is_system, is_false, blocks, sort_order)
        SELECT DISTINCT c.type, false, false, '${JSON.stringify(BASE_BLOCKS)}'::jsonb, 1000
        FROM calls c
        WHERE c.type IS NOT NULL
          AND btrim(c.type) <> ''
          AND NOT EXISTS (
              SELECT 1 FROM call_types ct WHERE ct.name = c.type
          );
    `);

    // Пустые строки в type превращаем в NULL — тип может быть не указан.
    pgm.sql(`UPDATE calls SET type = NULL WHERE type IS NOT NULL AND btrim(type) = '';`);

    pgm.addConstraint('calls', 'calls_type_fkey', {
        foreignKeys: {
            columns: 'type',
            references: 'call_types(name)',
            onUpdate: 'CASCADE',
            onDelete: 'RESTRICT',
        },
    });
};

exports.down = (pgm) => {
    pgm.dropConstraint('calls', 'calls_type_fkey');
    pgm.dropTable('call_types');
};

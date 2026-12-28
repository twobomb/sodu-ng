/* eslint-disable no-undef */
// ============================================================
// Справочник «Средства пожаротушения».
//  • Раньше список был жёстко зашит в карточке вызова.
//  • Теперь: таблица fire_extinguishing_means + сид прежних значений
//    и двух новых: «Потушено до прибытия», «Подручные средства».
//  • has_qty  — у средства указывается количество (стволы, СВП и т.п.);
//  • has_text — вместо количества вводится произвольный текст («Иные»);
//  • is_system — запись защищена от редактирования/удаления.
// ============================================================

const SEED = [
    // [name, has_qty, has_text, is_system]
    ['Хлопушки', false, false, false],
    ['РП-18', false, false, false],
    ['Ств. "Б"', true, false, false],
    ['Ств. "А"', true, false, false],
    ['Лафетный ствол', true, false, false],
    ['СВП', true, false, false],
    ['Потушено до прибытия', false, false, false],
    ['Подручные средства', false, false, false],
    ['Иные', false, true, true],
];

exports.up = (pgm) => {
    pgm.createTable('fire_extinguishing_means', {
        id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
        name: { type: 'text', notNull: true },
        has_qty: { type: 'boolean', notNull: true, default: false },
        has_text: { type: 'boolean', notNull: true, default: false },
        is_system: { type: 'boolean', notNull: true, default: false },
        sort_order: { type: 'integer', notNull: true, default: 0 },
        created_at: { type: 'timestamp with time zone', notNull: true, default: pgm.func('now()') },
        updated_at: { type: 'timestamp with time zone', notNull: true, default: pgm.func('now()') },
    });

    // Названия уникальны без учёта регистра
    pgm.sql(`
        CREATE UNIQUE INDEX fire_extinguishing_means_name_unique
        ON fire_extinguishing_means (lower(name));
    `);

    pgm.sql(
        `INSERT INTO fire_extinguishing_means (name, has_qty, has_text, is_system, sort_order)
         VALUES ${SEED.map(
            ([name, hasQty, hasText, isSystem], i) =>
                `('${name.replace(/'/g, "''")}', ${hasQty}, ${hasText}, ${isSystem}, ${(i + 1) * 10})`
        ).join(',')}`
    );
};

exports.down = (pgm) => {
    pgm.dropTable('fire_extinguishing_means');
};

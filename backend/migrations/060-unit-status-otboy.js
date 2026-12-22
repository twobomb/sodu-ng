/* eslint-disable no-undef */
// ============================================================
// Новый системный статус техники «Отбой».
// Дорожный (выездной) статус: аналог «Возвращается с места вызова» —
// ставится, если технику развернули, не доехав до места вызова.
// Цвет — голубой; group_kind = 'dispatch' (логика выездного статуса).
// ============================================================

exports.up = (pgm) => {
    pgm.sql(`
        INSERT INTO unit_statuses (name, short_name, color, color_name, sort_order, is_system, group_kind)
        SELECT 'Отбой', 'Отбой', '#0891b2', 'Голубой', 55, true, 'dispatch'
        WHERE NOT EXISTS (SELECT 1 FROM unit_statuses WHERE name = 'Отбой');
    `);

    // Если статус уже был создан вручную как обычный — приводим к выездному
    pgm.sql(`
        UPDATE unit_statuses
        SET group_kind = 'dispatch',
            is_system = true,
            color = COALESCE(color, '#0891b2')
        WHERE name = 'Отбой'
          AND group_kind <> 'dispatch';
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        DELETE FROM unit_statuses WHERE name = 'Отбой' AND is_system = true;
    `);
};

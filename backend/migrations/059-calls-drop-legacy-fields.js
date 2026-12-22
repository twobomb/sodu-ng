/* eslint-disable no-undef */
// ============================================================
// Удаление устаревших полей вызова из системы:
//   - incident_at     — «Дата и время возникновения события»
//   - fire_area       — «Площадь пожара»
//   - involved_staff  — блок «Привлекаемый личный состав»
// Колонки и индекс удаляются из таблицы calls.
// ============================================================

exports.up = (pgm) => {
    pgm.sql(`
        DROP INDEX IF EXISTS calls_incident_at_index;
        ALTER TABLE calls
            DROP COLUMN IF EXISTS incident_at,
            DROP COLUMN IF EXISTS fire_area,
            DROP COLUMN IF EXISTS involved_staff;
    `);
};

exports.down = (pgm) => {
    pgm.sql(`
        ALTER TABLE calls
            ADD COLUMN IF NOT EXISTS incident_at timestamp with time zone,
            ADD COLUMN IF NOT EXISTS fire_area numeric,
            ADD COLUMN IF NOT EXISTS involved_staff jsonb;
        CREATE INDEX IF NOT EXISTS calls_incident_at_index ON calls (incident_at);
    `);
};

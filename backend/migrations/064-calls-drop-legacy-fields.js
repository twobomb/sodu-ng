/* eslint-disable no-undef */
// ============================================================
// Удаление неиспользуемых полей карточки вызова:
//   - calls.municipality  — устаревшее текстовое поле (не использовалось);
//   - calls.municipality_id — округ теперь берётся из подразделения вызова;
//   - calls.dispatch_at, calls.arrival_at — время высылки/прибытия
//     хранится по каждой единице техники (call_units).
// ============================================================

exports.up = (pgm) => {
    pgm.dropIndex('calls', 'municipality_id');
    pgm.dropColumns('calls', ['municipality', 'municipality_id', 'dispatch_at', 'arrival_at']);
};

exports.down = (pgm) => {
    pgm.addColumns('calls', {
        municipality: { type: 'text' },
        municipality_id: {
            type: 'uuid',
            references: 'municipalities(id)',
            onDelete: 'SET NULL',
        },
        dispatch_at: { type: 'timestamp with time zone' },
        arrival_at: { type: 'timestamp with time zone' },
    });
    pgm.createIndex('calls', 'municipality_id');
};

/* eslint-disable no-undef */
// ============================================================
// «Время отбоя» техники на вызове.
// Заполняется вместо времени прибытия, если технику отозвали
// (статус «Отбой») — она не доехала до места вызова.
// ============================================================

exports.up = (pgm) => {
    pgm.addColumns('call_units', {
        canceled_at: { type: 'timestamp with time zone' },
    });
};

exports.down = (pgm) => {
    pgm.dropColumns('call_units', ['canceled_at']);
};

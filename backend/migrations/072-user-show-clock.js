/* eslint-disable no-undef */
// ============================================================
// Настройка пользователя: показывать ли часы «Время сервера» в шапке.
// По умолчанию включено.
// ============================================================

exports.up = (pgm) => {
    pgm.addColumns('users', {
        show_clock: { type: 'boolean', notNull: true, default: true },
    });
};

exports.down = (pgm) => {
    pgm.dropColumns('users', ['show_clock']);
};

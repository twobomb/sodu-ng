// ============================================================
// Определение реального IP клиента.
// В продакшене приложение работает за обратным прокси (nginx):
// сокет приходит с 127.0.0.1, а настоящий IP клиента прокси кладёт
// в заголовки X-Forwarded-For / X-Real-IP.
// В Express включён trust proxy (см. src/index.js), поэтому req.ip
// уже учитывает X-Forwarded-For; здесь дополнительно:
//  • убираем IPv4-mapped IPv6 префикс «::ffff:»;
//  • если всё же получился локальный адрес, пробуем X-Real-IP / X-Forwarded-For.
// ============================================================

// «::ffff:1.2.3.4» → «1.2.3.4»
const normalizeIp = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return null;
    if (s.toLowerCase().startsWith('::ffff:')) return s.slice(7);
    return s;
};

const isLoopback = (ip) =>
    ip === '127.0.0.1' || ip === '::1' || ip.startsWith('127.');

/**
 * Реальный IP клиента для записи в историю входов и логи.
 * @param {import('express').Request} req
 * @returns {string|null}
 */
const getClientIp = (req) => {
    const direct = normalizeIp(req?.ip || req?.socket?.remoteAddress || '');

    // req.ip не локальный → это уже реальный адрес клиента (trust proxy сработал)
    if (direct && !isLoopback(direct)) return direct;

    // Запрос пришёл от локального прокси — пробуем заголовки прокси
    const realIp = normalizeIp(req?.headers?.['x-real-ip']);
    if (realIp) return realIp;

    const xff = req?.headers?.['x-forwarded-for'];
    if (xff) {
        const first = normalizeIp(String(xff).split(',')[0]);
        if (first) return first;
    }

    return direct || null;
};

module.exports = { getClientIp, normalizeIp };

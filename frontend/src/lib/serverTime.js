import { getServerTime } from '../api/auth';

// ============================================================
// Единая точка «времени сервера» для всего фронтенда.
//
// Оффсет = серверное время − время компьютера. Он запрашивается при входе,
// обновляется каждые 5 минут и при возврате на вкладку/фокусе/появлении сети.
// Все автоподстановки времени (поля карточки вызова, техника, отбой и т.п.)
// используют getServerNow(), поэтому не зависят от часов компьютера
// пользователя и от «сна» JS-таймеров.
// ============================================================

let offsetMs = 0;
let synced = false;
let inFlight = null;
const listeners = new Set();

const applyOffset = (next) => {
    offsetMs = Number(next) || 0;
    synced = true;
    listeners.forEach((fn) => {
        try {
            fn(offsetMs);
        } catch {
            // слушатель не должен ломать синхронизацию
        }
    });
};

// Подписка на обновление оффсета (для часов в шапке и т.п.)
export const subscribeServerTimeOffset = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};

export const getServerTimeOffset = () => offsetMs;
export const isServerTimeSynced = () => synced;

// Текущее «серверное» время в мс: локальное сейчас + оффсет.
export const getServerNow = () => Date.now() + offsetMs;

const pad = (n) => String(n).padStart(2, '0');

// Серверное время → строка для input[type=datetime-local]
// (в локальном часовом поясе браузера — так же, как отображаются все даты)
export const formatLocalInputFromMs = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const serverNowLocalInput = () => formatLocalInputFromMs(getServerNow());

// Синхронизация оффсета с сервером (защита от параллельных запросов)
export const syncServerTime = () => {
    if (inFlight) return inFlight;
    const started = Date.now();
    inFlight = getServerTime()
        .then((res) => {
            const finished = Date.now();
            const serverNow = Number(res.data?.now);
            if (!Number.isFinite(serverNow)) return offsetMs;
            // Компенсируем половину сетевой задержки
            applyOffset(serverNow - (started + finished) / 2);
            return offsetMs;
        })
        .catch(() => offsetMs)
        .finally(() => {
            inFlight = null;
        });
    return inFlight;
};

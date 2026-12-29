const ACCESS_KEY = 'notify_call_access_enabled';
const UNIT_ADDED_KEY = 'notify_unit_added_enabled';
const NEW_USER_CALL_KEY = 'notify_new_user_call_enabled';
const UNIT_ADDED_DURATION_KEY = 'notify_unit_added_duration_sec';
const NEW_USER_CALL_DURATION_KEY = 'notify_new_user_call_duration_sec';
const EVENT_NAME = 'notification-prefs-changed';

const DEFAULT_DURATION_SEC = 15;
const MIN_DURATION_SEC = 3;
const MAX_DURATION_SEC = 300;

const readBool = (key) => {
    const value = localStorage.getItem(key);
    return value === null ? true : value === 'true';
};

const writeBool = (key, enabled) => {
    localStorage.setItem(key, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
};

const readDuration = (key) => {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === '') return DEFAULT_DURATION_SEC;
    const value = Number(raw);
    if (!Number.isFinite(value)) return DEFAULT_DURATION_SEC;
    return Math.min(MAX_DURATION_SEC, Math.max(MIN_DURATION_SEC, Math.round(value)));
};

const writeDuration = (key, seconds) => {
    const value = Math.min(
        MAX_DURATION_SEC,
        Math.max(MIN_DURATION_SEC, Math.round(Number(seconds) || DEFAULT_DURATION_SEC))
    );
    localStorage.setItem(key, String(value));
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
};

export const isCallAccessNotificationsEnabled = () => readBool(ACCESS_KEY);
export const setCallAccessNotificationsEnabled = (enabled) =>
    writeBool(ACCESS_KEY, enabled);

export const isUnitAddedNotificationsEnabled = () => readBool(UNIT_ADDED_KEY);
export const setUnitAddedNotificationsEnabled = (enabled) =>
    writeBool(UNIT_ADDED_KEY, enabled);

export const isNewUserCallNotificationsEnabled = () => readBool(NEW_USER_CALL_KEY);
export const setNewUserCallNotificationsEnabled = (enabled) =>
    writeBool(NEW_USER_CALL_KEY, enabled);

export const getUnitAddedNotificationDuration = () =>
    readDuration(UNIT_ADDED_DURATION_KEY);
export const setUnitAddedNotificationDuration = (seconds) =>
    writeDuration(UNIT_ADDED_DURATION_KEY, seconds);

export const getNewUserCallNotificationDuration = () =>
    readDuration(NEW_USER_CALL_DURATION_KEY);
export const setNewUserCallNotificationDuration = (seconds) =>
    writeDuration(NEW_USER_CALL_DURATION_KEY, seconds);

export const NOTIFICATION_DURATION_MIN = MIN_DURATION_SEC;
export const NOTIFICATION_DURATION_MAX = MAX_DURATION_SEC;
export const NOTIFICATION_DURATION_DEFAULT = DEFAULT_DURATION_SEC;

export const subscribeToNotificationPrefs = (cb) => {
    window.addEventListener(EVENT_NAME, cb);
    return () => window.removeEventListener(EVENT_NAME, cb);
};

import { initAudio } from './notificationSound';

const SOUND_KEY = 'call_sound_enabled';

export const isCallSoundEnabled = () => {
    const val = localStorage.getItem(SOUND_KEY);
    return val === null ? true : val === 'true';
};

export const setCallSoundEnabled = (enabled) => {
    localStorage.setItem(SOUND_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent('call:ui-prefs-changed'));
};

export const subscribeToCallUiPrefs = (cb) => {
    window.addEventListener('call:ui-prefs-changed', cb);
    return () => window.removeEventListener('call:ui-prefs-changed', cb);
};

/**
 * Сигнал о новом вызове — три тона (нисходящий затем высокий отклик).
 * Используется на страницах «Вызовы» и «Мониторинг вызовов» при создании
 * нового вызова, к которому у пользователя есть доступ.
 */
export const playNewCallSound = () => {
    const ctx = initAudio();
    if (!ctx) return;
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const tones = [
        { freq: 880, start: 0, dur: 0.12 },
        { freq: 660, start: 0.15, dur: 0.12 },
        { freq: 990, start: 0.3, dur: 0.18 },
    ];

    tones.forEach(({ freq, start, dur }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.exponentialRampToValueAtTime(0.3, now + start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.start(now + start);
        osc.stop(now + start + dur);
    });
};

// ============================================================
// Звук при открытии доступа к вызову — файл new_call.mp3
// ============================================================
const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const CALL_ACCESS_SOUND_URL = `${API_BASE}/sounds/new_call.mp3`;
const VEHICLE_ADDED_SOUND_URL = `${API_BASE}/sounds/vehicle_add.mp3`;
const NEW_USER_CALL_SOUND_URL = `${API_BASE}/sounds/new-user-call.mp3`;

let accessAudio = null;
let vehicleAddedAudio = null;
let newUserCallAudio = null;

export const stopCallAccessSound = () => {
    if (!accessAudio) return;
    try {
        accessAudio.pause();
        accessAudio.currentTime = 0;
    } catch {
        // Браузер мог уже освободить аудиоэлемент — ничего не делаем.
    }
    accessAudio = null;
};

/**
 * Проигрывает new_call.mp3 для всплывающего окна «У вас новый вызов».
 * Возвращает созданный Audio, чтобы вызывающий код мог остановить звук.
 */
export const playCallAccessSound = () => {
    stopCallAccessSound();
    if (typeof Audio === 'undefined') return null;

    try {
        const audio = new Audio(CALL_ACCESS_SOUND_URL);
        audio.preload = 'auto';
        accessAudio = audio;
        // Браузер может заблокировать автозапуск до первого клика —
        // окно при этом всё равно показывается.
        audio.play().catch(() => {});
        return audio;
    } catch {
        return null;
    }
};

export const stopVehicleAddedSound = () => {
    if (!vehicleAddedAudio) return;
    try {
        vehicleAddedAudio.pause();
        vehicleAddedAudio.currentTime = 0;
    } catch {
        // Аудиоэлемент уже мог быть освобождён браузером.
    }
    vehicleAddedAudio = null;
};

/** Звук уведомления «техника привязана к вызову» (vehicle_add.mp3). */
export const playVehicleAddedSound = () => {
    stopVehicleAddedSound();
    if (typeof Audio === 'undefined') return null;

    try {
        const audio = new Audio(VEHICLE_ADDED_SOUND_URL);
        audio.preload = 'auto';
        vehicleAddedAudio = audio;
        audio.play().catch(() => {});
        return audio;
    } catch {
        return null;
    }
};

export const stopNewUserCallSound = () => {
    if (!newUserCallAudio) return;
    try {
        newUserCallAudio.pause();
        newUserCallAudio.currentTime = 0;
    } catch {
        // Аудиоэлемент уже мог быть освобождён браузером.
    }
    newUserCallAudio = null;
};

/** Звук уведомления о новом вызове от ограниченного пользователя. */
export const playNewUserCallSound = () => {
    stopNewUserCallSound();
    if (typeof Audio === 'undefined') return null;

    try {
        const audio = new Audio(NEW_USER_CALL_SOUND_URL);
        audio.preload = 'auto';
        newUserCallAudio = audio;
        audio.play().catch(() => {});
        return audio;
    } catch {
        return null;
    }
};
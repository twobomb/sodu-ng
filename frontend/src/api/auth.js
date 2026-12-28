import apiClient from './client';

export const login = (username, password) =>
  apiClient.post('/auth/login', { username, password });

export const logout = () => apiClient.post('/auth/logout');

export const getCurrentUser = () => apiClient.get('/auth/me');

// Смена собственного пароля
export const changePassword = (currentPassword, newPassword) =>
  apiClient.post('/auth/change-password', {
    current_password: currentPassword,
    new_password: newPassword,
  });

// Текущее время сервера (мс) — для часов «Время сервера» в шапке
export const getServerTime = () => apiClient.get('/auth/server-time');

// Пользовательские настройки интерфейса (показывать ли часы)
export const updatePreferences = (data) => apiClient.patch('/auth/preferences', data);
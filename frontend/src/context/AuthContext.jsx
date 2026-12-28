import { createContext, useContext, useState, useEffect } from 'react';
import { login as apiLogin, logout as apiLogout, getCurrentUser } from '../api/auth';
import { syncServerTime } from '../lib/serverTime';
import { useQueryClient } from '@tanstack/react-query';

const AuthContext = createContext();


export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    // Время сервера нужно всему приложению (автоподстановки времени полей),
    // поэтому синхронизируем оффсет сразу и далее по таймеру/событиям.
    // Без токена запрос не отправляем — оффсет подтянется после входа.
    const runSync = () => {
      if (localStorage.getItem('token')) syncServerTime();
    };
    const initialId = setTimeout(runSync, 0);
    const syncId = setInterval(runSync, 5 * 60 * 1000);
    const onWake = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        runSync();
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);

    const token = localStorage.getItem('token');
    if (token) {
      getCurrentUser()
        .then((res) => setUser(res.data))
        .catch(() => {
          localStorage.removeItem('token');
          setUser(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }

    return () => {
      clearTimeout(initialId);
      clearInterval(syncId);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
    };
  }, []);

  const login = async (username, password) => {
    const res = await apiLogin(username, password);
    const { token, user } = res.data;
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    setUser(user);
    // Сразу подтягиваем оффсет времени сервера после входа
    syncServerTime();
    return user;
  };

  const refreshUser = async () => {
    const res = await getCurrentUser();
    const fresh = res.data;
    localStorage.setItem('user', JSON.stringify(fresh));
    setUser(fresh);
    return fresh;
  };

  // Локальное обновление данных пользователя (например, настройка «часы»),
  // без запроса к серверу — сервер уже сохранил значение.
  const updateUser = (patch) => {
    setUser((prev) => {
      const next = { ...(prev || {}), ...patch };
      localStorage.setItem('user', JSON.stringify(next));
      return next;
    });
  };

  const logout = async () => {
    try {
      await apiLogout();
    } catch (err) {
      // ignore
    }
    // Освобождаем все blob-url
    queryClient.getQueryCache().findAll({ queryKey: ['attachment-blob'] })
        .forEach((q) => {
          const url = q.state.data;
          if (typeof url === 'string' && url.startsWith('blob:')) {
            URL.revokeObjectURL(url);
          }
        });

    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
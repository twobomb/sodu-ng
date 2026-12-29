import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, MapPin, Siren, User, Building2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    playNewUserCallSound,
    stopNewUserCallSound,
} from '../lib/callNotificationSound';
import {
    isNewUserCallNotificationsEnabled,
    getNewUserCallNotificationDuration,
} from '../lib/notificationPrefs';

const EVENT_NAME = 'call:created-limited';

const NewUserCallNotification = () => {
    const navigate = useNavigate();
    const [notifications, setNotifications] = useState([]);
    const timersRef = useRef(new Map());

    const removeNotification = (id) => {
        const timer = timersRef.current.get(id);
        if (timer) clearTimeout(timer);
        timersRef.current.delete(id);
        setNotifications((prev) => prev.filter((n) => n._id !== id));
    };

    useEffect(() => {
        const timers = timersRef.current;
        const handleCreated = (event) => {
            if (!isNewUserCallNotificationsEnabled()) return;
            const payload = event.detail;
            if (!payload?.id) return;

            const item = {
                ...payload,
                _id: `${Date.now()}-${Math.random()}`,
            };
            setNotifications((prev) => [...prev, item]);
            playNewUserCallSound();

            const timer = setTimeout(() => {
                timers.delete(item._id);
                setNotifications((prev) => prev.filter((n) => n._id !== item._id));
            }, getNewUserCallNotificationDuration() * 1000);
            timers.set(item._id, timer);
        };

        window.addEventListener(EVENT_NAME, handleCreated);
        return () => {
            window.removeEventListener(EVENT_NAME, handleCreated);
            for (const timer of timers.values()) clearTimeout(timer);
            timers.clear();
            stopNewUserCallSound();
        };
    }, []);

    const goToCall = (item) => {
        removeNotification(item._id);
        if (item.id) navigate(`/calls/${item.id}`);
    };

    if (!notifications.length) return null;

    return (
        <div className="fixed bottom-4 right-4 z-[211] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2 pointer-events-none">
            {notifications.map((item) => (
                <div
                    key={item._id}
                    className="pointer-events-auto overflow-hidden rounded-xl border border-sky-200 bg-white shadow-[0_12px_35px_rgba(0,0,0,0.28)]"
                >
                    <div className="flex items-start gap-2 bg-gradient-to-r from-sky-600 to-orange-500 px-3 py-2 text-white">
                        <Siren className="mt-0.5 h-4 w-4 shrink-0" />
                        <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold uppercase tracking-wide">
                                Новый вызов от пользователя
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => removeNotification(item._id)}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white/80 hover:bg-white/20 hover:text-white"
                            title="Скрыть уведомление"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>

                    <div className="space-y-2 p-3">
                        <div className="text-xl font-black leading-tight text-slate-900">
                            {item.type || '—'}
                        </div>

                        <div className="space-y-1 text-xs text-slate-600">
                            <div className="flex items-start gap-1.5">
                                <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span>Создал: <span className="font-semibold text-slate-800">{item.creator_username || '—'}</span></span>
                            </div>
                            <div className="flex items-start gap-1.5">
                                <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="break-words">
                                    {item.departments?.length
                                        ? item.departments.join(', ')
                                        : 'Подразделения не указаны'}
                                </span>
                            </div>
                            {item.call_code && (
                                <div className="font-semibold text-slate-800">
                                    {item.call_code}
                                </div>
                            )}
                            {item.address && (
                                <div className="flex items-start gap-1.5">
                                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" />
                                    <span className="break-words">{item.address}</span>
                                </div>
                            )}
                        </div>

                        <Button
                            type="button"
                            size="sm"
                            onClick={() => goToCall(item)}
                            className="h-8 w-full rounded-lg bg-gradient-to-r from-sky-600 to-orange-500 text-xs font-bold hover:from-sky-700 hover:to-orange-600"
                        >
                            Перейти в вызов
                            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        </Button>
                    </div>
                </div>
            ))}
        </div>
    );
};

export default NewUserCallNotification;

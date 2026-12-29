import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ArrowRight,
    Building2,
    MapPin,
    Siren,
    Truck,
    Users,
    X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    playVehicleAddedSound,
    stopVehicleAddedSound,
} from '../lib/callNotificationSound';
import { isUnitAddedNotificationsEnabled, getUnitAddedNotificationDuration } from '../lib/notificationPrefs';

const EVENT_NAME = 'call:units-added';

const UnitAddedNotification = () => {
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
        const handleUnitsAdded = (event) => {
            if (!isUnitAddedNotificationsEnabled()) return;
            const payload = event.detail;
            if (!payload?.call?.id || !Array.isArray(payload.units)) return;
            if (!payload.units.length) return;

            const items = payload.units.map((unit) => ({
                ...unit,
                call: payload.call,
                can_view_call: !!payload.can_view_call,
                _id: `${Date.now()}-${Math.random()}`,
            }));

            setNotifications((prev) => [...prev, ...items]);
            playVehicleAddedSound();

            const autoHideMs = getUnitAddedNotificationDuration() * 1000;
            for (const item of items) {
                const timer = setTimeout(() => {
                    timers.delete(item._id);
                    setNotifications((prev) => prev.filter((n) => n._id !== item._id));
                }, autoHideMs);
                timers.set(item._id, timer);
            }
        };

        window.addEventListener(EVENT_NAME, handleUnitsAdded);
        return () => {
            window.removeEventListener(EVENT_NAME, handleUnitsAdded);
            for (const timer of timers.values()) clearTimeout(timer);
            timers.clear();
            stopVehicleAddedSound();
        };
    }, []);

    const goToCall = (item) => {
        const callId = item.call?.id;
        removeNotification(item._id);
        if (callId) navigate(`/calls/${callId}`);
    };

    if (!notifications.length) return null;

    return (
        <div className="fixed bottom-4 right-4 z-[210] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2 pointer-events-none">
            {notifications.map((item) => (
                <div
                    key={item._id}
                    className="pointer-events-auto overflow-hidden rounded-xl border border-orange-200 bg-white shadow-[0_12px_35px_rgba(0,0,0,0.28)]"
                >
                    <div className="flex items-start gap-2 bg-gradient-to-r from-orange-500 to-red-600 px-3 py-2 text-white">
                        <Truck className="mt-0.5 h-4 w-4 shrink-0" />
                        <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold uppercase tracking-wide">
                                Техника привязана к вызову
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
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <div className="break-words text-base font-black leading-tight text-slate-900">
                                    {item.unit_name || 'Техника'}
                                </div>
                                {item.plate_number && (
                                    <div className="font-mono text-[11px] font-semibold text-slate-500">
                                        {item.plate_number}
                                    </div>
                                )}
                            </div>
                            <div className="shrink-0 rounded-md bg-orange-100 px-2 py-1 text-center">
                                <div className="text-[9px] font-bold uppercase text-orange-600">Тип</div>
                                <div className="text-sm font-black text-orange-700">
                                    {item.type_short_name || item.type_name || '—'}
                                </div>
                            </div>
                        </div>

                        <div className="space-y-1 text-xs text-slate-600">
                            <div className="flex items-start gap-1.5">
                                <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="break-words">{item.department_name || '—'}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span>
                                    {item.squad_number
                                        ? `Отделение №${item.squad_number}`
                                        : 'Отделение не указано'}
                                </span>
                            </div>
                        </div>

                        <div className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
                            <div className="flex items-center gap-1.5">
                                <Siren className="h-3.5 w-3.5 shrink-0 text-red-500" />
                                <span className="font-semibold text-slate-800">
                                    {item.call?.call_code || 'Вызов'}
                                </span>
                                <span>· {item.call?.type || '—'}</span>
                            </div>
                            {item.call?.address && (
                                <div className="mt-1 flex items-start gap-1.5">
                                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500" />
                                    <span className="break-words">{item.call.address}</span>
                                </div>
                            )}
                        </div>

                        {item.can_view_call ? (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => goToCall(item)}
                                className="h-8 w-full rounded-lg bg-gradient-to-r from-orange-500 to-red-600 text-xs font-bold hover:from-orange-600 hover:to-red-700"
                            >
                                Перейти в вызов
                                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                            </Button>
                        ) : (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-500">
                                В данный момент вам закрыт доступ к этому вызову
                            </div>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
};

export default UnitAddedNotification;


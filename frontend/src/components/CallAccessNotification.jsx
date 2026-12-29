import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, MapPin, Siren, Truck, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { playCallAccessSound, stopCallAccessSound } from '../lib/callNotificationSound';
import { isCallAccessNotificationsEnabled } from '../lib/notificationPrefs';

const EVENT_NAME = 'call:access-granted';

/**
 * Крупное уведомление о том, что пользователю открыли доступ к вызову.
 * Событие приходит по socket только тем, у кого доступ появился именно сейчас.
 */
const CallAccessNotification = () => {
    const navigate = useNavigate();
    const [queue, setQueue] = useState([]);

    useEffect(() => {
        const handleGranted = (event) => {
            const payload = event.detail;
            if (!payload?.id) return;
            if (!isCallAccessNotificationsEnabled()) return;
            setQueue((prev) => [
                ...prev,
                {
                    ...payload,
                    _notificationId: `${Date.now()}-${Math.random()}`,
                },
            ]);
        };

        window.addEventListener(EVENT_NAME, handleGranted);
        return () => window.removeEventListener(EVENT_NAME, handleGranted);
    }, []);

    const current = queue[0] || null;
    const currentKey = current?._notificationId || null;

    // Звук стартует для текущего окна. При закрытии/переходе cleanup
    // останавливает файл, даже если он ещё не доиграл.
    useEffect(() => {
        if (!currentKey) return undefined;
        playCallAccessSound();
        return () => stopCallAccessSound();
    }, [currentKey]);

    if (!current) return null;

    const units = Array.isArray(current.units) ? current.units : [];
    const address = String(current.address || '').trim();

    const closeCurrent = () => {
        stopCallAccessSound();
        setQueue((prev) => prev.slice(1));
    };

    const goToCall = () => {
        const targetId = current.id;
        stopCallAccessSound();
        setQueue((prev) => prev.slice(1));
        if (targetId) navigate(`/calls/${targetId}`);
    };

    return (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6">
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="call-access-title"
                className="w-full max-w-3xl max-h-[94vh] overflow-y-auto rounded-3xl border-4 border-red-500 bg-white shadow-[0_25px_80px_rgba(0,0,0,0.55)]"
            >
                <div className="bg-gradient-to-r from-red-600 via-orange-500 to-amber-500 px-5 py-5 text-white sm:px-7">
                    <div className="flex items-center gap-4">
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/20 shadow-inner">
                            <Siren className="h-10 w-10 animate-pulse" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-[0.25em] text-white/80">
                                СОДУ · Новый вызов
                            </div>
                            <h1
                                id="call-access-title"
                                className="text-3xl font-black leading-tight sm:text-4xl"
                            >
                                У вас новый вызов!
                            </h1>
                            {current.call_code && (
                                <div className="mt-1 text-base font-bold text-white/90 break-words">
                                    {current.call_code}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                <div className="space-y-4 p-5 sm:p-7">
                    <div className="rounded-2xl border-2 border-red-200 bg-red-50 p-4 sm:p-5">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-700">
                            <Siren className="h-4 w-4" />
                            Тип вызова
                        </div>
                        <div className="mt-1 break-words text-3xl font-black leading-tight text-red-700 sm:text-4xl">
                            {current.type || '—'}
                        </div>
                    </div>

                    {address && (
                        <div className="rounded-2xl border-2 border-orange-200 bg-orange-50 p-4 sm:p-5">
                            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-orange-700">
                                <MapPin className="h-4 w-4" />
                                Адрес
                            </div>
                            <div className="mt-1 break-words text-2xl font-black leading-snug text-slate-900 sm:text-3xl">
                                {address}
                            </div>
                        </div>
                    )}

                    {units.length > 0 && (
                        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                            <div className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-600">
                                <Truck className="h-5 w-5 text-orange-500" />
                                Привлечённая техника
                                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-black text-slate-700">
                                    {units.length}
                                </span>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {units.map((unit, index) => (
                                    <div
                                        key={unit.unit_id || `${unit.unit_name}-${index}`}
                                        className="rounded-xl border-2 border-slate-200 bg-white p-4 shadow-sm"
                                    >
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="break-words text-xl font-black leading-tight text-slate-900 sm:text-2xl">
                                                    {unit.unit_name || 'Техника'}
                                                </div>
                                                {unit.plate_number && (
                                                    <div className="mt-1 font-mono text-sm font-semibold text-slate-500">
                                                        {unit.plate_number}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="shrink-0 rounded-lg bg-orange-100 px-3 py-1.5 text-center">
                                                <div className="text-[10px] font-bold uppercase tracking-wider text-orange-700">
                                                    Тип
                                                </div>
                                                <div className="text-lg font-black leading-tight text-orange-700">
                                                    {unit.type_short_name || unit.type_name || '—'}
                                                </div>
                                            </div>
                                        </div>

                                        {unit.type_name && unit.type_name !== unit.type_short_name && (
                                            <div className="mt-1 text-sm font-semibold text-orange-700">
                                                {unit.type_name}
                                            </div>
                                        )}

                                        <div className="mt-3 space-y-1.5 text-sm font-semibold text-slate-700 sm:text-base">
                                            <div className="flex items-start gap-2">
                                                <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                                                <span className="break-words">
                                                    {unit.department_name || 'Подразделение не указано'}
                                                </span>
                                            </div>
                                            {unit.squad_number && (
                                                <div className="flex items-center gap-2">
                                                    <Users className="h-4 w-4 shrink-0 text-slate-400" />
                                                    <span>Отделение №{unit.squad_number}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="sticky bottom-0 flex flex-col-reverse gap-3 border-t border-slate-200 bg-white/95 p-4 sm:flex-row sm:p-5">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={closeCurrent}
                        className="h-14 flex-1 rounded-xl border-2 border-slate-300 text-base font-bold text-slate-700 hover:bg-slate-100"
                    >
                        <X className="mr-2 h-5 w-5" />
                        Закрыть окно
                    </Button>
                    <Button
                        type="button"
                        onClick={goToCall}
                        className="h-14 flex-1 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-base font-bold text-white shadow-lg hover:from-red-700 hover:to-orange-600"
                    >
                        Перейти в вызов
                        <ArrowRight className="ml-2 h-5 w-5" />
                    </Button>
                </div>
            </div>
        </div>
    );
};

export default CallAccessNotification;

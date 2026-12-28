import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Clock, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { updatePreferences } from '../api/auth';
import {
    getServerTimeOffset,
    isServerTimeSynced,
    subscribeServerTimeOffset,
    syncServerTime,
} from '../lib/serverTime';

const pad = (n) => String(n).padStart(2, '0');

// Полное время с секундами в локальном часовом поясе
const fmtFull = (d) =>
    `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

const fmtClock = (d) =>
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

// Разница «сервер − компьютер» в удобном виде
const fmtDiff = (ms) => {
    const sec = Math.round(ms / 1000);
    if (sec === 0) return 'меньше секунды';
    const abs = Math.abs(sec);
    const h = Math.floor(abs / 3600);
    const m = Math.floor((abs % 3600) / 60);
    const s = abs % 60;
    const parts = [];
    if (h) parts.push(`${h} ч`);
    if (m) parts.push(`${m} мин`);
    if (s || !parts.length) parts.push(`${s} с`);
    return `${sec > 0 ? '+' : '−'}${parts.join(' ')}`;
};

// ============================================================
// Часы «Время сервера» в шапке.
//
// Показывают не «своё» тикающее время, а Date.now() (время компьютера)
// + оффсет «сервер − компьютер». Оффсет обновляется при загрузке, каждые
// 5 минут, при возврате на вкладку, фокусе окна и восстановлении сети.
// Поэтому если вкладка «уснула» (браузер притормозил таймеры), после
// пробуждения часы всё равно показывают верное серверное время.
// ============================================================
const ServerClock = ({ onHidden }) => {
    const { updateUser } = useAuth();
    // Оффсет хранится глобально (lib/serverTime) и синхронизируется в AuthProvider,
    // поэтому часы работают одинаково и при скрытых/открытых часах.
    const [offset, setOffset] = useState(() => getServerTimeOffset());
    const [synced, setSynced] = useState(() => isServerTimeSynced());
    const [now, setNow] = useState(() => Date.now());
    const [open, setOpen] = useState(false);
    const [hiding, setHiding] = useState(false);

    useEffect(() => {
        const initialId = setTimeout(() => {
            syncServerTime();
        }, 0);
        const unsubscribe = subscribeServerTimeOffset((v) => {
            setOffset(v);
            setSynced(true);
        });
        return () => {
            clearTimeout(initialId);
            unsubscribe();
        };
    }, []);

    // Тикаем ежесекундно, но само время всегда = локальное сейчас + оффсет
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(id);
    }, []);

    const serverDate = new Date(now + offset);
    const localDate = new Date(now);

    const hideClock = async () => {
        if (hiding) return;
        setHiding(true);
        try {
            await updatePreferences({ show_clock: false });
            updateUser({ show_clock: false });
            setOpen(false);
            // Центрированное подтверждение показывает родитель (NavBar):
            // этот компонент сразу размонтируется вместе с часами.
            onHidden?.();
        } catch (e) {
            toast.error(e?.response?.data?.error || 'Не удалось скрыть часы');
        } finally {
            setHiding(false);
        }
    };

    return (
        <>
            <Button
                variant="outline"
                onClick={() => setOpen(true)}
                title="Время сервера — нажмите, чтобы увидеть разницу с вашим компьютером"
                className="h-10 rounded-lg border-orange-200 bg-orange-50/70 px-3 font-mono text-lg font-semibold leading-none tabular-nums text-slate-900 shadow-sm hover:bg-orange-100 hover:text-orange-700 hover:border-orange-300"
            >
                <Clock className="h-5 w-5 mr-2 text-orange-500" />
                {synced ? fmtClock(serverDate) : '--:--:--'}
            </Button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-md rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Clock className="h-5 w-5 text-orange-500" />
                            Время сервера
                        </DialogTitle>
                    </DialogHeader>

                    <div className="space-y-2 text-sm">
                        <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                            <span className="text-slate-600">Время компьютера</span>
                            <span className="font-mono font-medium text-slate-800">
                                {fmtFull(localDate)}
                            </span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                            <span className="text-slate-600">Время сервера</span>
                            <span className="font-mono font-medium text-slate-800">
                                {synced ? fmtFull(serverDate) : 'нет данных'}
                            </span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                            <span className="text-amber-800">Разница (сервер − компьютер)</span>
                            <span className="font-mono font-semibold text-amber-800">
                                {synced ? fmtDiff(offset) : '—'}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                        <Button
                            variant="outline"
                            onClick={hideClock}
                            disabled={hiding}
                            className="rounded-lg border-slate-200 text-slate-600 hover:bg-slate-50"
                            title="Скрыть часы (вернуть — Настройки → Время)"
                        >
                            <EyeOff className="h-4 w-4 mr-2" />
                            Скрыть часы
                        </Button>
                        <Button onClick={() => setOpen(false)} className="rounded-lg">
                            Закрыть
                        </Button>
                    </div>

                    <p className="text-[11px] text-slate-400">
                        Вернуть часы можно через «Дополнительно → Настройки → Время».
                    </p>
                </DialogContent>
            </Dialog>
        </>
    );
};

export default ServerClock;

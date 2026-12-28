import { useState } from 'react';
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from '@/components/ui/card';
import { Clock } from 'lucide-react';
import { toast } from 'sonner';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAuth } from '../../context/AuthContext';
import { updatePreferences } from '../../api/auth';

// Вкладка «Время» — настройки часов «Время сервера» в шапке.
// Доступна всем пользователям; значение хранится в профиле (users.show_clock).
const TimeTab = () => {
    const { user, updateUser } = useAuth();
    const enabled = user?.show_clock !== false;
    const [saving, setSaving] = useState(false);
    // Центрированное подтверждение после скрытия часов
    const [hiddenInfoOpen, setHiddenInfoOpen] = useState(false);

    const toggle = async () => {
        if (saving) return;
        const next = !enabled;
        setSaving(true);
        try {
            await updatePreferences({ show_clock: next });
            updateUser({ show_clock: next });
            if (next) {
                toast.success('Часы включены');
            } else {
                setHiddenInfoOpen(true);
            }
        } catch (e) {
            toast.error(e?.response?.data?.error || 'Не удалось сохранить настройку');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Clock className="h-5 w-5 text-orange-500" />
                    Время
                </CardTitle>
                <CardDescription>
                    Настройки часов «Время сервера» в шапке системы.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={enabled}
                        disabled={saving}
                        onChange={toggle}
                        className="h-4 w-4 mt-0.5 accent-orange-600 disabled:opacity-50"
                    />
                    <span>
                        <span className="block text-sm font-medium text-slate-800">
                            Отображать часы
                        </span>
                        <span className="block text-xs text-slate-500">
                            Показывать в шапке текущее время сервера. Значение сохраняется
                            в профиле пользователя и действует на всех устройствах. По
                            умолчанию включено.
                        </span>
                    </span>
                </label>
            </CardContent>

            {/* Центрированное подтверждение после скрытия часов */}
            <AlertDialog open={hiddenInfoOpen} onOpenChange={setHiddenInfoOpen}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Часы скрыты</AlertDialogTitle>
                        <AlertDialogDescription>
                            Вернуть их можно здесь же: «Дополнительно → Настройки → Время» —
                            поставьте галочку «Отображать часы».
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogAction
                            onClick={() => setHiddenInfoOpen(false)}
                            className="rounded-lg"
                        >
                            Понятно
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Card>
    );
};

export default TimeTab;

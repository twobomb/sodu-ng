import { useState } from 'react';
import { Bell, Siren, Truck, UserPlus } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    isCallAccessNotificationsEnabled,
    setCallAccessNotificationsEnabled,
    isUnitAddedNotificationsEnabled,
    setUnitAddedNotificationsEnabled,
    isNewUserCallNotificationsEnabled,
    setNewUserCallNotificationsEnabled,
    getUnitAddedNotificationDuration,
    setUnitAddedNotificationDuration,
    getNewUserCallNotificationDuration,
    setNewUserCallNotificationDuration,
    NOTIFICATION_DURATION_MIN,
    NOTIFICATION_DURATION_MAX,
} from '../../lib/notificationPrefs';

const NotificationRow = ({ icon, title, description, on, onToggle }) => (
    <div className="rounded-lg border border-slate-200 p-3">
        <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
                {icon}
                <div>
                    <div className="text-sm font-medium text-slate-800">{title}</div>
                    <div className="text-xs text-slate-500">{description}</div>
                </div>
            </div>
            <Switch checked={on} onCheckedChange={onToggle} aria-label={title} />
        </div>
    </div>
);

const NotificationsTab = () => {
    const [callAccessOn, setCallAccessOn] = useState(isCallAccessNotificationsEnabled());
    const [unitAddedOn, setUnitAddedOn] = useState(isUnitAddedNotificationsEnabled());
    const [newUserCallOn, setNewUserCallOn] = useState(isNewUserCallNotificationsEnabled());
    const [unitDuration, setUnitDuration] = useState(getUnitAddedNotificationDuration());
    const [newUserCallDuration, setNewUserCallDuration] = useState(
        getNewUserCallNotificationDuration()
    );

    const toggleCallAccess = (value) => {
        setCallAccessOn(value);
        setCallAccessNotificationsEnabled(value);
    };

    const toggleUnitAdded = (value) => {
        setUnitAddedOn(value);
        setUnitAddedNotificationsEnabled(value);
    };

    const toggleNewUserCall = (value) => {
        setNewUserCallOn(value);
        setNewUserCallNotificationsEnabled(value);
    };

    const saveDuration = (raw, setLocal, setPref) => {
        const value = Math.min(
            NOTIFICATION_DURATION_MAX,
            Math.max(NOTIFICATION_DURATION_MIN, Math.round(Number(raw) || 0))
        );
        setLocal(value);
        setPref(value);
    };

    return (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Bell className="h-5 w-5 text-orange-500" />
                    Всплывающие уведомления
                </CardTitle>
                <CardDescription>
                    Настройка уведомлений о вызовах для текущего браузера.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <NotificationRow
                    icon={
                        callAccessOn ? (
                            <Siren className="h-4 w-4 text-orange-500 flex-shrink-0" />
                        ) : (
                            <Siren className="h-4 w-4 text-slate-400 flex-shrink-0" />
                        )
                    }
                    title="Открыт доступ к вызову"
                    description="Показывать крупное окно «У вас новый вызов» и проигрывать звук new_call.mp3 при появлении доступа."
                    on={callAccessOn}
                    onToggle={toggleCallAccess}
                />
                <NotificationRow
                    icon={
                        unitAddedOn ? (
                            <Truck className="h-4 w-4 text-orange-500 flex-shrink-0" />
                        ) : (
                            <Truck className="h-4 w-4 text-slate-400 flex-shrink-0" />
                        )
                    }
                    title="Техника привязана к вызову"
                    description="Показывать небольшие уведомления справа снизу и проигрывать звук vehicle_add.mp3 при добавлении техники."
                    on={unitAddedOn}
                    onToggle={toggleUnitAdded}
                />
                <NotificationRow
                    icon={
                        newUserCallOn ? (
                            <UserPlus className="h-4 w-4 text-orange-500 flex-shrink-0" />
                        ) : (
                            <UserPlus className="h-4 w-4 text-slate-400 flex-shrink-0" />
                        )
                    }
                    title="Новый вызов от ограниченного пользователя"
                    description="Показывать уведомление справа снизу пользователям с доступом ко всем вызовам и проигрывать звук new-user-call.mp3."
                    on={newUserCallOn}
                    onToggle={toggleNewUserCall}
                />

                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                        <Label htmlFor="unit-notification-duration">Время показа: техника</Label>
                        <div className="flex items-center gap-2">
                            <Input
                                id="unit-notification-duration"
                                type="number"
                                min={NOTIFICATION_DURATION_MIN}
                                max={NOTIFICATION_DURATION_MAX}
                                value={unitDuration}
                                onChange={(e) => setUnitDuration(e.target.value)}
                                onBlur={(e) =>
                                    saveDuration(
                                        e.target.value,
                                        setUnitDuration,
                                        setUnitAddedNotificationDuration
                                    )
                                }
                                className="rounded-lg w-24"
                            />
                            <span className="text-sm text-slate-500">секунд</span>
                        </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                        <Label htmlFor="new-call-notification-duration">Время показа: новый вызов</Label>
                        <div className="flex items-center gap-2">
                            <Input
                                id="new-call-notification-duration"
                                type="number"
                                min={NOTIFICATION_DURATION_MIN}
                                max={NOTIFICATION_DURATION_MAX}
                                value={newUserCallDuration}
                                onChange={(e) => setNewUserCallDuration(e.target.value)}
                                onBlur={(e) =>
                                    saveDuration(
                                        e.target.value,
                                        setNewUserCallDuration,
                                        setNewUserCallNotificationDuration
                                    )
                                }
                                className="rounded-lg w-24"
                            />
                            <span className="text-sm text-slate-500">секунд</span>
                        </div>
                    </div>
                </div>
                <p className="text-xs text-slate-500">
                    Допустимое время показа — от {NOTIFICATION_DURATION_MIN} до{' '}
                    {NOTIFICATION_DURATION_MAX} секунд.
                </p>

                <p className="text-xs text-slate-500">
                    Настройка хранится в браузере пользователя, поэтому её нужно задать
                    на каждом рабочем месте.
                </p>
            </CardContent>
        </Card>
    );
};

export default NotificationsTab;

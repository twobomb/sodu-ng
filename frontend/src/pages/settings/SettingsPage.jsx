import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from '@/components/ui/card';
import {
    Settings,
    Settings2,
    Wrench,
    HardDrive,
    Volume2,
    Bell,
    MessageSquareMore,
    ShieldCheck,
    Clock,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { usePermissions } from '../../hooks/usePermissions';
import SystemTab from './SystemTab';
import FilesTab from './FilesTab';
import SoundsTab from './SoundsTab';
import NotificationsTab from './NotificationsTab';
import SoduTab from './SoduTab';
import SecurityTab from './SecurityTab';
import TimeTab from './TimeTab';

const SettingsPage = () => {
    const { isDeveloper, has } = usePermissions();
    const [searchParams] = useSearchParams();

    // «Системные» — только для разработчика
    const showSystem = isDeveloper;
    // «Управление файлами» — по правилу доступа
    const showFiles = has('settings.files');
    // «Звуки» — доступны всем пользователям
    const showSounds = true;
    // «Уведомления» — доступны всем пользователям
    const showNotifications = true;
    // «Безопасность» — доступна всем (смена собственного пароля)
    const showSecurity = true;
    // «Время» (часы «Время сервера») — доступна всем
    const showTime = true;
    // «Настройки чата» — только если есть доступ к чату
    const showChatSettings = has('chat.use');
    // «Настройки СОДУ» — только по праву sodu.settings
    const showSodu = has('sodu.settings');

    const availableTabs = [];
    if (showSystem) availableTabs.push('system');
    if (showFiles) availableTabs.push('files');
    if (showSounds) availableTabs.push('sounds');
    if (showNotifications) availableTabs.push('notifications');
    if (showSecurity) availableTabs.push('security');
    if (showTime) availableTabs.push('time');
    if (showChatSettings) availableTabs.push('chat-settings');
    if (showSodu) availableTabs.push('sodu');

    // Вкладка по умолчанию (как было) — либо вкладка из ссылки (?tab=security)
    const preferredDefault = showSystem
        ? 'system'
        : showFiles
            ? 'files'
            : showSodu
                ? 'sodu'
                : 'sounds';
    const requestedTab = searchParams.get('tab');
    const defaultTab =
        requestedTab && availableTabs.includes(requestedTab)
            ? requestedTab
            : preferredDefault;

    // Открыть чат сразу на странице настроек в чате
    const openChatSettings = () =>
        window.dispatchEvent(new CustomEvent('chat:open-settings'));

    return (
        <div className="space-y-4 max-w-5xl">
            <div>
                <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                    <Settings className="h-6 w-6 text-orange-500" />
                    Настройки
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                    Системные настройки, управление файлами, звуки и безопасность
                </p>
            </div>

            <Tabs defaultValue={defaultTab}>
                <TabsList
                    className="bg-white shadow-sm rounded-xl p-1 inline-flex flex-wrap items-center justify-start gap-1 h-auto w-auto max-w-full group-data-horizontal/tabs:h-auto [&>*]:flex-none"
                    style={{ height: 'auto' }}
                >
                    {showSystem && (
                        <TabsTrigger
                            value="system"
                            className="rounded-lg data-[state=active]:bg-orange-500 data-[state=active]:text-white px-4"
                        >
                            <Wrench className="h-4 w-4 mr-2" />
                            Системные
                        </TabsTrigger>
                    )}
                    {showFiles && (
                        <TabsTrigger
                            value="files"
                            className="rounded-lg data-[state=active]:bg-orange-500 data-[state=active]:text-white px-4"
                        >
                            <HardDrive className="h-4 w-4 mr-2" />
                            Управление файлами
                        </TabsTrigger>
                    )}
                    {showSounds && (
                        <TabsTrigger
                            value="sounds"
                            className="rounded-lg data-[state=active]:bg-orange-500 data-[state=active]:text-white px-4"
                        >
                            <Volume2 className="h-4 w-4 mr-2" />
                            Звуки
                        </TabsTrigger>
                    )}
                    {showNotifications && (
                        <TabsTrigger
                            value="notifications"
                            className="rounded-lg data-[state=active]:bg-orange-500 data-[state=active]:text-white px-4"
                        >
                            <Bell className="h-4 w-4 mr-2" />
                            Уведомления
                        </TabsTrigger>
                    )}
                    {showSecurity && (
                        <TabsTrigger
                            value="security"
                            className="rounded-lg data-[state=active]:bg-orange-500 data-[state=active]:text-white px-4"
                        >
                            <ShieldCheck className="h-4 w-4 mr-2" />
                            Безопасность
                        </TabsTrigger>
                    )}
                    {showTime && (
                        <TabsTrigger
                            value="time"
                            className="rounded-lg data-[state=active]:bg-orange-500 data-[state=active]:text-white px-4"
                        >
                            <Clock className="h-4 w-4 mr-2" />
                            Время
                        </TabsTrigger>
                    )}
                    {showChatSettings && (
                        <TabsTrigger
                            value="chat-settings"
                            onClick={openChatSettings}
                            className="rounded-lg data-[state=active]:bg-orange-500 data-[state=active]:text-white px-4"
                        >
                            <Settings2 className="h-4 w-4 mr-2" />
                            Настройки чата
                        </TabsTrigger>
                    )}
                    {showSodu && (
                        <TabsTrigger
                            value="sodu"
                            className="rounded-lg data-[state=active]:bg-orange-500 data-[state=active]:text-white px-4"
                        >
                            <Settings2 className="h-4 w-4 mr-2" />
                            Настройки СОДУ
                        </TabsTrigger>
                    )}
                </TabsList>

                {showSystem && (
                    <TabsContent value="system" className="mt-4">
                        <SystemTab />
                    </TabsContent>
                )}

                {showFiles && (
                    <TabsContent value="files" className="mt-4">
                        <FilesTab />
                    </TabsContent>
                )}

                {showSounds && (
                    <TabsContent value="sounds" className="mt-4">
                        <SoundsTab />
                    </TabsContent>
                )}

                {showNotifications && (
                    <TabsContent value="notifications" className="mt-4">
                        <NotificationsTab />
                    </TabsContent>
                )}

                {showSecurity && (
                    <TabsContent value="security" className="mt-4">
                        <SecurityTab />
                    </TabsContent>
                )}

                {showChatSettings && (
                    <TabsContent value="chat-settings" className="mt-4">
                        <Card className="rounded-2xl border-slate-200 shadow-sm">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-lg">
                                    <Settings2 className="h-5 w-5 text-orange-500" />
                                    Настройки чата
                                </CardTitle>
                                <CardDescription>
                                    Откроется чат со страницей настроек.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Button
                                    onClick={openChatSettings}
                                    className="bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 rounded-lg gap-2"
                                >
                                    <MessageSquareMore className="h-4 w-4" />
                                    Открыть настройки чата
                                </Button>
                            </CardContent>
                        </Card>
                    </TabsContent>
                )}

                {showTime && (
                    <TabsContent value="time" className="mt-4">
                        <TimeTab />
                    </TabsContent>
                )}

                {showSodu && (
                    <TabsContent value="sodu" className="mt-4">
                        <SoduTab />
                    </TabsContent>
                )}
            </Tabs>
        </div>
    );
};

export default SettingsPage;
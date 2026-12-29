import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ChatProvider } from './context/ChatContext';
import { useServerAvailability } from './hooks/useServerAvailability';
import ConnectionOverlay from './components/ConnectionOverlay';

import LoginPage from './pages/LoginPage';
import Layout from './pages/Layout';

import CallsList from './pages/calls/CallsList';
import CallDetail from './pages/calls/CallDetail';
import CallMonitor from './pages/calls/CallMonitor';
import UnitsList from './pages/units/UnitsList';
import PersonnelList from './pages/personnel/PersonnelList';
import UsersList from './pages/users/UsersList';
import OnlineUsers from './pages/users/OnlineUsers';
import LoginHistoryPage from './pages/users/LoginHistoryPage';
import RolesList from './pages/roles/RolesList';
import DepartmentsList from './pages/departments/DepartmentsList.jsx';
import DepartmentTypesList from './pages/departments/DepartmentTypesList.jsx';
import MunicipalitiesList from './pages/municipalities/MunicipalitiesList.jsx';
import GarrisonsList from './pages/garrisons/GarrisonsList.jsx';
import FireCategoriesList from './pages/dictionaries/FireCategoriesList.jsx';
import FireCausesList from './pages/dictionaries/FireCausesList.jsx';
import FireNonaccountList from './pages/dictionaries/FireNonaccountList.jsx';
import FireExtinguishingMeansList from './pages/dictionaries/FireExtinguishingMeansList.jsx';
import CallTypesList from './pages/dictionaries/CallTypesList.jsx';
import SettingsPage from './pages/settings/SettingsPage';

import PermissionRoute from './components/PermissionRoute';
import HomeRedirect from './components/HomeRedirect';
import MaintenanceGuard from './components/MaintenanceGuard';
import UnitTypesList from './components/units/UnitTypesList';
import UnitsGrid from './pages/units/UnitsGrid';
import HelpPage from './pages/HelpPage';
import LineNotesPage from './pages/reports/LineNotesPage';
import CallJournalPage from './pages/reports/CallJournalPage';
import DailyStatementPage from './pages/reports/DailyStatementPage';
import CallSamplePage from './pages/reports/CallSamplePage';
import RtpReportPage from './pages/reports/RtpReportPage';
import { Toaster } from '@/components/ui/sonner';

// Глобальные умолчания запросов.
// refetchOnMount / refetchOnWindowFocus / refetchOnReconnect = false — иначе при
// каждом монтировании/фокусе/реконнекте ВСЕ активные useQuery перезапрашивают
// данные, что на одно сокет-событие (например, сообщение в чате) давало «пачку»
// из одинаковых GET-запросов (когда виджет перерисовывается многократно).
// Первичная загрузка при этом НЕ ломается: если данных в кеше ещё нет — запрос
// выполнится. Актуальность держим через инвалидации (socket) и refetchInterval.
const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            refetchOnMount: false,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
        },
    },
});

// ============================================================
// Предохранитель против «циклов refetch» (баг при обмене между 2 клиентами).
// Классический источник «шторма»: серия invalidateQueries за короткий срок
// вызывает refetchQueries, который (см. стек @tanstack_react-query.js:2434)
// прогоняет ВСЕ затронутые query через Array.map → десятки одинаковых GET.
// Здесь мы ограничиваем частоту рефетчей по ИНВАЛИДАЦИЯМ: глобально не чаще
// одного запланированного прогона за REFETCH_QUERIES_THROTTLE_MS. Актуальность
// НЕ страдает: свежие данные чата и так приходят мгновенно через
// queryClient.setQueryData (real-time), а инвалидации лишь подтверждают/догоняют.
const REFETCH_QUERIES_THROTTLE_MS = 1500;
const _refetchQueries = queryClient.refetchQueries.bind(queryClient);
let _lastRefetchAt = 0;
let _pendingRefetch = null;
const _runRefetch = (filters, options) => {
    _lastRefetchAt = Date.now();
    return _refetchQueries(filters, options);
};
queryClient.refetchQueries = (filters, options) => {
    const now = Date.now();
    if (now - _lastRefetchAt >= REFETCH_QUERIES_THROTTLE_MS) {
        return _runRefetch(filters, options);
    }
    // Уже недавно рефетчили (шторм) — откладываем один финальный прогон.
    if (_pendingRefetch === null) {
        const wait = REFETCH_QUERIES_THROTTLE_MS - (now - _lastRefetchAt) + 1;
        _pendingRefetch = setTimeout(() => {
            _pendingRefetch = null;
            _runRefetch(filters, options);
        }, wait);
    }
    return Promise.resolve();
};

const PrivateRoute = ({ children }) => {
    const { user, loading } = useAuth();
    if (loading) {
        return (
            <div className="flex items-center justify-center h-screen">
                Загрузка...
            </div>
        );
    }
    if (!user) return <Navigate to="/login" replace />;
    return children;
};

// Data Router — нужен для useBlocker (предупреждение о несохранённых данных)
const router = createBrowserRouter([
    { path: '/login', element: <LoginPage /> },
    {
        path: '/',
        element: (
            <PrivateRoute>
                <Layout />
            </PrivateRoute>
        ),
        children: [
            { index: true, element: <HomeRedirect /> },
            {
                path: 'units-grid',
                element: (
                    <PermissionRoute permission="units.view">
                        <UnitsGrid />
                    </PermissionRoute>
                ),
            },
            {
                path: 'calls',
                element: (
                    <PermissionRoute permission="calls.view">
                        <CallsList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'calls/:id',
                element: (
                    <PermissionRoute permission="calls.view">
                        <CallDetail />
                    </PermissionRoute>
                ),
            },
            {
                path: 'units',
                element: (
                    <PermissionRoute permission="units.view">
                        <UnitsList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'personnel',
                element: (
                    <PermissionRoute permission="personnel.view">
                        <PersonnelList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'calls-monitor',
                element: (
                    <PermissionRoute permission="calls.view">
                        <CallMonitor />
                    </PermissionRoute>
                ),
            },
            { path: 'help', element: <HelpPage /> },
            {
                path: 'unit-types',
                element: (
                    <PermissionRoute permission="units.view">
                        <UnitTypesList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'departments',
                element: (
                    <PermissionRoute permission="departments.view">
                        <DepartmentsList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'municipalities',
                element: (
                    <PermissionRoute permission="departments.view">
                        <MunicipalitiesList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'department-types',
                element: (
                    <PermissionRoute permission="departments.view">
                        <DepartmentTypesList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'garrisons',
                element: (
                    <PermissionRoute permission="departments.view">
                        <GarrisonsList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'dictionaries/fire-categories',
                element: (
                    <PermissionRoute permission="calls.view">
                        <FireCategoriesList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'dictionaries/fire-causes',
                element: (
                    <PermissionRoute permission="calls.view">
                        <FireCausesList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'dictionaries/fire-nonaccount',
                element: (
                    <PermissionRoute permission="calls.view">
                        <FireNonaccountList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'dictionaries/fire-extinguishing-means',
                element: (
                    <PermissionRoute permission="calls.view">
                        <FireExtinguishingMeansList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'dictionaries/call-types',
                element: (
                    <PermissionRoute permission="calls.manage_types">
                        <CallTypesList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'users',
                element: (
                    <PermissionRoute permission="users.view">
                        <UsersList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'online',
                element: (
                    <PermissionRoute permission="users.view_online">
                        <OnlineUsers />
                    </PermissionRoute>
                ),
            },
            {
                path: 'roles',
                element: (
                    <PermissionRoute permission="roles.view">
                        <RolesList />
                    </PermissionRoute>
                ),
            },
            {
                path: 'login-history',
                element: (
                    <PermissionRoute permission="users.login_history">
                        <LoginHistoryPage />
                    </PermissionRoute>
                ),
            },
            {
                path: 'settings',
                element: <SettingsPage />,
            },
            {
                path: 'reports/line-notes',
                element: (
                    <PermissionRoute permission="line_notes.view">
                        <LineNotesPage />
                    </PermissionRoute>
                ),
            },
            {
                path: 'reports/call-journal',
                element: (
                    <PermissionRoute permission="call_journal.export">
                        <CallJournalPage />
                    </PermissionRoute>
                ),
            },
            {
                path: 'reports/daily-statement',
                element: (
                    <PermissionRoute permission="daily_statement.export">
                        <DailyStatementPage />
                    </PermissionRoute>
                ),
            },
            {
                path: 'reports/rtp-report',
                element: (
                    <PermissionRoute permission="rtp_report.view">
                        <RtpReportPage />
                    </PermissionRoute>
                ),
            },
            {
                path: 'reports/call-samples',
                element: (
                    <PermissionRoute permission="call_samples.view">
                        <CallSamplePage />
                    </PermissionRoute>
                ),
            },
            { path: '*', element: <Navigate to="/" replace /> },
        ],
    },
]);

function App() {
    const offline = useServerAvailability();

    return (
        <>
            {offline && <ConnectionOverlay />}
            <QueryClientProvider client={queryClient}>
                <AuthProvider>
                    <ChatProvider>
                        <MaintenanceGuard>
                            <RouterProvider router={router} />
                        </MaintenanceGuard>
                    </ChatProvider>
                </AuthProvider>
            </QueryClientProvider>
            <Toaster />
        </>
    );
}

export default App;
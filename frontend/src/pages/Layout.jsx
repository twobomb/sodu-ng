import { Outlet } from 'react-router-dom';
import NavBar from '../components/NavBar';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../hooks/useSocket';
import ChatWidget from '../components/chat/ChatWidget';
import SystemBroadcastModal from '../components/SystemBroadcastModal';
import CallAccessNotification from '../components/CallAccessNotification';
import UnitAddedNotification from '../components/UnitAddedNotification';
import NewUserCallNotification from '../components/NewUserCallNotification';
import PasswordExpiryNotice from '../components/PasswordExpiryNotice';
const Layout = () => {
    const { user } = useAuth();

    // Держим socket-соединение активным всё время, пока пользователь авторизован.
    // Именно здесь приходят события: online_users, force_refresh, force_logout,
    // maintenance_mode_on/off.
    useSocket();

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-slate-100 to-slate-200">
            <NavBar />
            <div className="px-8 pt-6 pb-24 max-w-full">
                {/* Предупреждение о сроке действия пароля (если скоро истекает) */}
                <PasswordExpiryNotice />
                <Outlet />
            </div>
            {user && <ChatWidget />}
            {user && <SystemBroadcastModal />}
            {user && <CallAccessNotification />}
            {user && <UnitAddedNotification />}
            {user && <NewUserCallNotification />}
        </div>
    );
};

export default Layout;
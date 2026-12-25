import { Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from './components/app-layout';
import NotMatch from './pages/NotMatch';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Register from './pages/Register';
import { MonthlyTransactionsView } from './pages/Transactions';
import { Wallets } from './pages/Wallets';
import Profile from './pages/Profile';
import Assets from './pages/Assets';
import Bills from './pages/Bills';
import Notifications from './pages/Notifications';
import TransactionDetail from './pages/TransactionDetail';
import { useAuth } from '@/contexts/auth.context';

const ProtectedRoutes = ({ children }: { children: React.ReactNode }) => {
    const { user } = useAuth();
    return user ? children : <Navigate to="/login" replace />;
};

const tabs = (
    <>
        <Route path="" element={<Dashboard />} />
        <Route path="transactions" element={<MonthlyTransactionsView />} />
        {/* not /assets: that is the build folder, so a reload would hit nginx, not the app */}
        <Route path="portfolio" element={<Assets />} />
        <Route path="profile" element={<Profile />} />
        <Route path="stats" element={<Navigate to="/" replace />} />
        <Route path="settings" element={<Navigate to="/profile" replace />} />
        <Route path="*" element={<NotMatch />} />
    </>
);

// Pages that open over a tab page. Their paths must also be listed in parentOf (use-app-navigate.ts)
const pushed = (
    <>
        <Route path="transactions/:id" element={<TransactionDetail />} />
        <Route path="wallets" element={<Wallets />} />
        <Route path="bills" element={<Bills />} />
        <Route path="notifications" element={<Notifications />} />
    </>
);

export default function Router() {
    const { user } = useAuth();
    return (
        <Routes>
            {/* Auth routes without AppLayout */}
            <Route path="login" element={user ? <Navigate to="/" replace /> : <Login />} />
            <Route path="register" element={user ? <Navigate to="/" replace /> : <Register />} />
            {/* Protected routes with AppLayout */}
            <Route path="*" element={<ProtectedRoutes><AppLayout tabs={tabs} pushed={pushed} /></ProtectedRoutes>} />
        </Routes>
    );
}

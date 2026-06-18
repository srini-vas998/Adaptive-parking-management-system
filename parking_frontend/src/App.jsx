import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import useStore from './store/useStore';
import { ParkingWebSocket } from './api/websocket';
import Navbar from './components/Navbar';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import SignUpPage from './pages/SignUpPage';
import DriverDashboard from './pages/DriverDashboard';
import NavigationPage from './pages/NavigationPage';
import AdminDashboard from './pages/AdminDashboard';

// Notification component
function Notification() {
  const notification = useStore((s) => s.notification);
  if (!notification) return null;
  const colors = {
    success: 'bg-green-900/80 border-green-700 text-green-300',
    error: 'bg-red-900/80 border-red-700 text-red-300',
    info: 'bg-blue-900/80 border-blue-700 text-blue-300',
  };
  return (
    <div className={`fixed bottom-6 right-6 z-[9999] border rounded-xl px-4 py-3 text-sm font-medium shadow-xl transition-all ${colors[notification.type] || colors.info}`}>
      {notification.msg}
    </div>
  );
}

// Auth guard
function RequireAuth({ children, adminOnly = false }) {
  const token = useStore((s) => s.token);
  const user = useStore((s) => s.user);
  if (!token) return <Navigate to="/login" replace />;
  if (adminOnly && user?.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return children;
}

// Layout with navbar
function AppLayout({ children }) {
  return (
    <div className="min-h-screen bg-[#0a0e1a]">
      <Navbar />
      <main>{children}</main>
    </div>
  );
}

export default function App() {
  const token = useStore((s) => s.token);
  const selectedLotId = useStore((s) => s.selectedLotId);
  const applyWsUpdate = useStore((s) => s.applyWsUpdate);
  const setWsStatus   = useStore((s) => s.setWsStatus);
  const wsRef = useRef(null);

  // Persist token
  useEffect(() => {
    if (token) localStorage.setItem('token', token);
  }, [token]);

  // Connect / reconnect WebSocket whenever logged-in user or lot changes
  useEffect(() => {
    if (!token || !selectedLotId) {
      wsRef.current?.disconnect();
      wsRef.current = null;
      setWsStatus('disconnected');
      return;
    }
    // Disconnect previous connection if lot changed
    wsRef.current?.disconnect();

    const ws = new ParkingWebSocket(
      selectedLotId,
      (msg) => applyWsUpdate(msg),
      (status) => setWsStatus(status)
    );
    ws.connect();
    wsRef.current = ws;

    return () => {
      ws.disconnect();
    };
  }, [token, selectedLotId]);

  return (
    <>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignUpPage />} />

        <Route path="/dashboard" element={
          <RequireAuth>
            <AppLayout><DriverDashboard /></AppLayout>
          </RequireAuth>
        } />

        <Route path="/navigation" element={
          <RequireAuth>
            <AppLayout><NavigationPage /></AppLayout>
          </RequireAuth>
        } />

        <Route path="/admin" element={
          <RequireAuth adminOnly>
            <AppLayout><AdminDashboard /></AppLayout>
          </RequireAuth>
        } />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Notification />
    </>
  );
}

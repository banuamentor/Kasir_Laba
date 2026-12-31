import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { SuperAdminPanel } from './components/SuperAdminPanel';
import { TenantDashboard } from './components/TenantDashboard';
import { ChangePasswordPage } from './components/ChangePasswordPage';
import { OfflineIndicator } from './components/PWAInstallButton';
import { getDashboardPathForRole } from './utils/kasirlaba';

function normalizePath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return clean;
}

function AppRouter() {
  const { user, isBooting } = useAuth();
  const [path, setPath] = useState<string>(() => normalizePath(window.location.pathname));

  const navigate = useCallback((nextPath: string) => {
    const normalized = normalizePath(nextPath);
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setPath(normalized);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPath(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Route guards once initial silent refresh completes
  useEffect(() => {
    if (isBooting) return;

    if (user) {
      const targetDash = getDashboardPathForRole(user.role);
      if (path === '/' || path === '/login') {
        if (window.location.pathname !== targetDash) {
          window.history.replaceState({}, '', targetDash);
        }
        setPath(targetDash);
      } else if (path === '/admin' && user.role !== 'super_admin') {
        navigate('/dashboard');
      } else if (path === '/dashboard' && user.role === 'super_admin') {
        navigate('/admin');
      }
    } else {
      if (path === '/admin' || path === '/dashboard' || path === '/change-password') {
        navigate('/login');
      }
    }
  }, [isBooting, user, path, navigate]);

  if (isBooting) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 text-center">
        <p className="font-display text-xl font-extrabold tracking-tight text-slate-900">
          KasirLaba
        </p>
        <p className="mt-2 text-sm text-slate-500">Memeriksa sesi masuk perangkat Anda...</p>
      </div>
    );
  }

  if (user) {
    if (path === '/change-password') {
      return <ChangePasswordPage onNavigate={navigate} />;
    }
    if (user.role === 'super_admin') {
      return <SuperAdminPanel onNavigate={navigate} />;
    }
    return <TenantDashboard onNavigate={navigate} />;
  }

  if (path === '/login') {
    return <LoginPage onNavigate={navigate} />;
  }

  return <LandingPage user={user} onNavigate={navigate} />;
}

export default function App() {
  return (
    <AuthProvider>
      <OfflineIndicator />
      <AppRouter />
    </AuthProvider>
  );
}

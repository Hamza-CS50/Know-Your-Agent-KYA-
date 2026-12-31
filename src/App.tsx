import { useCallback, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { LandingPage } from './features/public/LandingPage';
import { LoginPage } from './features/public/LoginPage';
import { PublicVerifierPage } from './features/public/PublicVerifierPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { AgentsRegistryPage } from './features/agents/AgentsRegistryPage';
import { RegisterAgentPage } from './features/agents/RegisterAgentPage';
import { AgentDetailPage } from './features/agents/AgentDetailPage';
import { VerificationCenterPage } from './features/verification/VerificationCenterPage';
import { CredentialsVaultPage } from './features/credentials/CredentialsVaultPage';
import { MonitoringPage } from './features/monitoring/MonitoringPage';
import { AuditCenterPage } from './features/audit/AuditCenterPage';
import { DeveloperPortalPage } from './features/developers/DeveloperPortalPage';
import { SettingsPage } from './features/settings/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function parseRoute(pathname: string): { section: string; param?: string } {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/landing') return { section: 'landing' };
  if (clean === '/login' || clean === '/register') return { section: clean.slice(1) };
  if (clean.startsWith('/verify/')) {
    return { section: 'verify', param: decodeURIComponent(clean.slice('/verify/'.length)) };
  }
  if (clean === '/verify') return { section: 'verify' };
  if (clean === '/dashboard') return { section: 'dashboard' };
  if (clean === '/agents/new') return { section: 'agents-new' };
  if (clean.startsWith('/agents/')) {
    return { section: 'agent-detail', param: decodeURIComponent(clean.slice('/agents/'.length)) };
  }
  if (clean === '/agents') return { section: 'agents' };
  if (clean === '/reviews') return { section: 'reviews' };
  if (clean === '/credentials') return { section: 'credentials' };
  if (clean === '/monitoring') return { section: 'monitoring' };
  if (clean === '/audit') return { section: 'audit' };
  if (clean === '/developers') return { section: 'developers' };
  if (clean === '/settings') return { section: 'settings' };
  return { section: 'landing' };
}

function KyaRouter() {
  const { user, loading } = useAuth();
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');

  const navigate = useCallback((to: string) => {
    const next = to.startsWith('/') ? to : `/${to}`;
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    setPathname(next);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const route = parseRoute(pathname);
  const isAuthPage = route.section === 'login' || route.section === 'register';

  useEffect(() => {
    if (user && isAuthPage) {
      navigate('/dashboard');
    }
  }, [user, isAuthPage, navigate]);

  const isPublic =
    route.section === 'landing' || isAuthPage || route.section === 'verify';

  if (route.section === 'landing') {
    return <LandingPage onNavigate={navigate} isAuthenticated={Boolean(user)} />;
  }

  if (route.section === 'verify') {
    return (
      <PublicVerifierPage
        initialCredentialId={route.param}
        onNavigate={navigate}
        isAuthenticated={Boolean(user)}
      />
    );
  }

  if (isAuthPage) {
    if (user) return null;
    return (
      <LoginPage
        defaultMode={route.section === 'register' ? 'register' : 'login'}
        onSuccess={() => navigate('/dashboard')}
        onNavigate={navigate}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0A0B0E] flex items-center justify-center text-[#6C7486] text-xs font-mono">
        Verifying session…
      </div>
    );
  }

  if (!user && !isPublic) {
    return (
      <LoginPage
        defaultMode="login"
        onSuccess={() => navigate(pathname)}
        onNavigate={navigate}
      />
    );
  }

  const activeNav =
    route.section === 'agent-detail' || route.section === 'agents-new' ? 'agents' : route.section;

  return (
    <AppShell activeNav={activeNav} onNavigate={navigate}>
      {route.section === 'dashboard' && <DashboardPage onNavigate={navigate} />}
      {route.section === 'agents' && <AgentsRegistryPage onNavigate={navigate} />}
      {route.section === 'agents-new' && <RegisterAgentPage onNavigate={navigate} />}
      {route.section === 'agent-detail' && route.param && (
        <AgentDetailPage agentId={route.param} onNavigate={navigate} />
      )}
      {route.section === 'reviews' && <VerificationCenterPage onNavigate={navigate} />}
      {route.section === 'credentials' && <CredentialsVaultPage onNavigate={navigate} />}
      {route.section === 'monitoring' && <MonitoringPage onNavigate={navigate} />}
      {route.section === 'audit' && <AuditCenterPage onNavigate={navigate} />}
      {route.section === 'developers' && <DeveloperPortalPage />}
      {route.section === 'settings' && <SettingsPage />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <KyaRouter />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

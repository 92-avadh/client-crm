import React, { Suspense, lazy, useState, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { api, clearToken, setToken, clearApiCache } from './services/api';
import { AppProvider, useApp } from './context/AppContext';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { LoginScreen } from './components/auth/LoginScreen';
import { OnboardingWizard } from './components/auth/OnboardingWizard';
import { StarParticles } from './components/layout/StarParticles';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { Check, AlertCircle, Info, X } from 'lucide-react';
import { ROUTES, DEFAULT_ROUTE } from './routes';
import { getDefaultPermissionsForRole } from './components/team/permissionsConfig';
import { PremiumLogoLoader } from './components/common/PremiumLogoLoader';
import { SubscriptionBanner } from './components/common/SubscriptionBanner';
import { GlobalTooltipLayer } from './components/common/GlobalTooltipLayer';
import {
  isNotificationSupported,
  getNotificationPermission,
  enableDeviceNotifications,
  getServiceWorkerRegistration,
} from './services/nativeNotification';

/* ------------------------------------------------------------------ */
/*  Lazy-loaded route components — code splitting for smaller bundle    */
/* ------------------------------------------------------------------ */
const importDashboard = () => import('./components/dashboard/Dashboard').then(m => ({ default: m.Dashboard }));
const importClients = () => import('./components/clients/ClientsManager').then(m => ({ default: m.ClientsManager }));
const importInvoices = () => import('./components/invoices/InvoicesManager').then(m => ({ default: m.InvoicesManager }));
const importFinance = () => import('./components/finance/FinanceManager').then(m => ({ default: m.FinanceManager }));
const importExpenses = () => import('./components/expenses/ExpensesManager').then(m => ({ default: m.ExpensesManager }));
const importProjectsAndTasks = () => import('./components/projects/ProjectsAndTasks').then(m => ({ default: m.ProjectsAndTasks }));
const importMeetings = () => import('./components/calendar/MeetingsCalendar').then(m => ({ default: m.MeetingsCalendar }));
const importLeads = () => import('./components/leads/LeadsPipeline').then(m => ({ default: m.LeadsPipeline }));
const importSettings = () => import('./components/settings/SettingsManager').then(m => ({ default: m.SettingsManager }));
const importTeam = () => import('./components/team/TeamManager').then(m => ({ default: m.TeamManager }));
const importInbox = () => import('./components/inbox/InboxManager').then(m => ({ default: m.InboxManager }));
const importRetention = () => import('./components/retention/RetentionEngine').then(m => ({ default: m.RetentionEngine }));
const importPortal = () => import('./components/portal/ClientPortal').then(m => ({ default: m.ClientPortal }));
const importLanding = () => import('./components/landing/LandingPage').then(m => ({ default: m.LandingPage }));
const importIntake = () => import('./components/intake/ClientIntakePage').then(m => ({ default: m.ClientIntakePage }));
const importLegal = () => import('./components/legal/LegalPages').then(m => ({ default: m.LegalPage }));

const Dashboard = lazy(importDashboard);
const ClientsManager = lazy(importClients);
const InvoicesManager = lazy(importInvoices);
const FinanceManager = lazy(importFinance);
const ExpensesManager = lazy(importExpenses);
const ProjectsAndTasks = lazy(importProjectsAndTasks);
const MeetingsCalendar = lazy(importMeetings);
const LeadsPipeline = lazy(importLeads);
const SettingsManager = lazy(importSettings);
const TeamManager = lazy(importTeam);
const InboxManager = lazy(importInbox);
const RetentionEngine = lazy(importRetention);
const ClientPortal = lazy(importPortal);
const LandingPage = lazy(importLanding);
const ClientIntakePage = lazy(importIntake);
const LegalPage = lazy(importLegal);

export const prefetchRoute = (tab: string) => {
  switch (tab) {
    case 'dashboard': importDashboard(); break;
    case 'clients': importClients(); break;
    case 'invoices': importInvoices(); break;
    case 'finance': importFinance(); break;
    case 'expenses': importExpenses(); break;
    case 'projects':
    case 'tasks': importProjectsAndTasks(); break;
    case 'meetings': importMeetings(); break;
    case 'leads': importLeads(); break;
    case 'settings': importSettings(); break;
    case 'team': importTeam(); break;
    case 'inbox': importInbox(); break;
    case 'retention': importRetention(); break;
    default: break;
  }
};

/* ------------------------------------------------------------------ */
/*  404 Not Found page                                                 */
/* ------------------------------------------------------------------ */
const NotFound: React.FC = () => {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '60vh',
      textAlign: 'center',
      padding: '24px',
    }}>
      <div style={{
        fontSize: 72,
        fontWeight: 900,
        color: 'var(--text-primary, #0a0a0a)',
        lineHeight: 1,
        marginBottom: 8,
      }}>
        404
      </div>
      <h2 style={{
        fontSize: 20,
        fontWeight: 700,
        color: 'var(--text-primary, #0a0a0a)',
        margin: '0 0 8px',
      }}>
        Page not found
      </h2>
      <p style={{
        fontSize: 14,
        color: 'var(--text-secondary, #666)',
        margin: '0 0 24px',
        maxWidth: 360,
      }}>
        The page you're looking for doesn't exist or has been moved.
      </p>
      <a
        href={DEFAULT_ROUTE}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '10px 20px',
          background: 'var(--text-primary, #0a0a0a)',
          color: 'var(--solid-btn-text)',
          borderRadius: 10,
          fontSize: 14,
          fontWeight: 600,
          textDecoration: 'none',
        }}
      >
        Go to Dashboard
      </a>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Scroll restoration — scroll to top on route change                 */
/* ------------------------------------------------------------------ */
const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

/* ------------------------------------------------------------------ */
/*  Page loading fallback for lazy components                          */
/* ------------------------------------------------------------------ */
const PageLoader: React.FC = () => (
  <PremiumLogoLoader variant="fullscreen" message="Loading workspace..." size="md" />
);

/* ------------------------------------------------------------------ */
/*  Splash — shown while the saved session is being restored.          */
/*  Critical: while this renders, NO route is mounted, so nothing can  */
/*  redirect away from the URL the user actually opened.               */
/* ------------------------------------------------------------------ */
const Splash: React.FC = () => (
  <PremiumLogoLoader variant="fullscreen" message="Restoring secure workspace..." size="lg" />
);

/* ------------------------------------------------------------------ */
/*  MainLayout — renders sidebar + topbar + <Outlet /> for child routes */
/* ------------------------------------------------------------------ */
const MainLayout: React.FC = () => {
  const { toasts, apiError, dismissToast } = useApp();

  React.useEffect(() => {
    const timer = setTimeout(() => {
      [
        'clients', 'projects', 'tasks', 'invoices', 'finance', 'expenses',
        'meetings', 'leads', 'team', 'inbox', 'settings'
      ].forEach(prefetchRoute);
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      className="flex min-h-screen transition-colors duration-200 relative"
      style={{
        background: 'var(--bg, #ffffff)',
        color: 'var(--text-primary, #0a0a0a)',
      }}
    >
      <StarParticles />
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        <Topbar />
        <SubscriptionBanner />
        <main className="app-main flex-1 w-full max-w-full min-w-0">
          {apiError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger-border)',
                color: 'var(--danger-text)',
                borderRadius: 10,
                padding: '11px 14px',
                marginBottom: 16,
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{apiError}</span>
            </div>
          )}
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Toast Notification Container */}
      <div className="fixed bottom-6 right-6 z-[2000] flex flex-col gap-2.5 pointer-events-none items-end">
        {toasts.map((t) => {
          const isError = t.type === 'error';
          const isInfo = t.type === 'info';
          const borderColor = isError ? '#fecaca' : isInfo ? '#bfdbfe' : '#bbf7d0';
          const textColor = isError ? '#991b1b' : isInfo ? '#1e40af' : '#065f46';
          const iconBg = isError ? '#fef2f2' : isInfo ? '#eff6ff' : '#e6f7ef';
          const iconColor = isError ? '#dc2626' : isInfo ? '#2563eb' : '#047857';

          return (
            <div
              key={t.id}
              className="pointer-events-auto toast-slide-in"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 13,
                padding: '11px 20px 11px 12px',
                borderRadius: 22,
                background: '#ffffff',
                border: `1px solid ${borderColor}`,
                boxShadow: '0 10px 25px -4px rgba(0, 0, 0, 0.06), 0 4px 10px -2px rgba(0, 0, 0, 0.02)',
                maxWidth: 420,
                minWidth: 260,
                position: 'relative',
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  background: iconBg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {isError ? (
                  <AlertCircle size={18} strokeWidth={2.4} style={{ color: iconColor }} />
                ) : isInfo ? (
                  <Info size={18} strokeWidth={2.4} style={{ color: iconColor }} />
                ) : (
                  <Check size={18} strokeWidth={2.5} style={{ color: iconColor }} />
                )}
              </div>
              <span
                style={{
                  flex: 1,
                  fontSize: 14.5,
                  fontWeight: 500,
                  color: textColor,
                  lineHeight: 1.4,
                  letterSpacing: '-0.01em',
                }}
              >
                {t.message}
              </span>
              <button
                onClick={() => dismissToast(t.id)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: textColor,
                  opacity: 0.35,
                  padding: 4,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '50%',
                  flexShrink: 0,
                  marginLeft: 4,
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.opacity = '0.9';
                  e.currentTarget.style.backgroundColor = iconBg;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.opacity = '0.35';
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
                title="Dismiss"
                aria-label="Dismiss notification"
              >
                <X size={14} strokeWidth={2.2} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  AppRoutes — lives INSIDE <BrowserRouter> so it can read the        */
/*  current location for post-login redirect-back.                     */
/* ------------------------------------------------------------------ */
interface AppRoutesProps {
  isLoggedIn: boolean;
  loginUser: any;
  loginError: string;
  loginLoading: boolean;
  onLogin: (credentials: { email: string; password: string; agencyId?: string; portalType?: 'company' | 'employee' } | string, password?: string) => Promise<void>;
  onLogout: () => void;
  onClearError?: () => void;
}

/* ------------------------------------------------------------------ */
/*  PermissionGate — restricts child route access based on permissions */
/* ------------------------------------------------------------------ */
const PermissionGate: React.FC<{ module: string; children: React.ReactNode }> = ({ module, children }) => {
  const { currentUser } = useApp();
  const role = currentUser.role;

  // Admins have unrestricted access to all features
  if (role === 'admin') return <>{children}</>;

  // Fallback to role default permissions if custom permissions list is not explicitly populated
  const permissions = (currentUser.permissions && currentUser.permissions.length > 0)
    ? currentUser.permissions
    : getDefaultPermissionsForRole(role);

  if (permissions && permissions.includes(module)) {
    return <>{children}</>;
  }

  const firstAllowed = permissions && permissions[0];
  const redirectPath = firstAllowed && ROUTES[firstAllowed as keyof typeof ROUTES]
    ? ROUTES[firstAllowed as keyof typeof ROUTES]
    : DEFAULT_ROUTE;
  return <Navigate to={redirectPath} replace />;
};

const AppRoutes: React.FC<AppRoutesProps> = ({
  isLoggedIn, loginUser, loginError, loginLoading, onLogin, onLogout, onClearError,
}) => {
  const location = useLocation();
  const intendedPath = (location.state as any)?.from?.pathname || DEFAULT_ROUTE;

  return (
    <Routes>
      <Route
        path="/"
        element={
          <Suspense fallback={<PageLoader />}>
            <LandingPage isLoggedIn={isLoggedIn} />
          </Suspense>
        }
      />
      <Route
        path="/home"
        element={
          <Suspense fallback={<PageLoader />}>
            <LandingPage isLoggedIn={isLoggedIn} />
          </Suspense>
        }
      />
      <Route
        path="/privacy-policy"
        element={
          <Suspense fallback={<PageLoader />}>
            <LegalPage kind="privacy" />
          </Suspense>
        }
      />
      <Route
        path="/privacy"
        element={
          <Suspense fallback={<PageLoader />}>
            <LegalPage kind="privacy" />
          </Suspense>
        }
      />
      <Route
        path="/terms"
        element={
          <Suspense fallback={<PageLoader />}>
            <LegalPage kind="terms" />
          </Suspense>
        }
      />
      <Route
        path="/terms-and-conditions"
        element={
          <Suspense fallback={<PageLoader />}>
            <LegalPage kind="terms" />
          </Suspense>
        }
      />
      <Route
        path="/terms-of-service"
        element={
          <Suspense fallback={<PageLoader />}>
            <LegalPage kind="terms" />
          </Suspense>
        }
      />
      <Route
        path="/security"
        element={
          <Suspense fallback={<PageLoader />}>
            <LegalPage kind="security" />
          </Suspense>
        }
      />
      <Route
        path="/portal/:token"
        element={
          <Suspense fallback={<div style={{ minHeight: '100vh', background: 'var(--bg-app)' }} />}>
            <ClientPortal />
          </Suspense>
        }
      />
      <Route
        path="/portal"
        element={
          <Suspense fallback={<div style={{ minHeight: '100vh', background: 'var(--bg-app)' }} />}>
            <ClientPortal />
          </Suspense>
        }
      />
      <Route
        path="/portal/login"
        element={
          <Suspense fallback={<div style={{ minHeight: '100vh', background: 'var(--bg-app)' }} />}>
            <ClientPortal />
          </Suspense>
        }
      />
      <Route
        path="/onboard"
        element={
          <Suspense fallback={<PageLoader />}>
            <ClientIntakePage />
          </Suspense>
        }
      />
      <Route
        path="/onboard/:agencySlug"
        element={
          <Suspense fallback={<PageLoader />}>
            <ClientIntakePage />
          </Suspense>
        }
      />
      <Route
        path="/login"
        element={
          isLoggedIn ? (
            <Navigate to={intendedPath} replace />
          ) : (
            <LoginScreen defaultMode="signin" defaultPortal="company" onLogin={onLogin} loginError={loginError} loginLoading={loginLoading} onClearError={onClearError} />
          )
        }
      />
      <Route
        path="/login/company"
        element={
          isLoggedIn ? (
            <Navigate to={intendedPath} replace />
          ) : (
            <LoginScreen defaultMode="signin" defaultPortal="company" onLogin={onLogin} loginError={loginError} loginLoading={loginLoading} onClearError={onClearError} />
          )
        }
      />
      <Route
        path="/login/employee"
        element={
          isLoggedIn ? (
            <Navigate to={intendedPath} replace />
          ) : (
            <LoginScreen defaultMode="signin" defaultPortal="employee" onLogin={onLogin} loginError={loginError} loginLoading={loginLoading} onClearError={onClearError} />
          )
        }
      />
      <Route
        path="/signup"
        element={
          isLoggedIn ? (
            <Navigate to={intendedPath} replace />
          ) : (
            <LoginScreen defaultMode="register" defaultPortal="company" onLogin={onLogin} loginError={loginError} loginLoading={loginLoading} onClearError={onClearError} />
          )
        }
      />
      <Route
        element={
          isLoggedIn ? (
            <AppProvider initialUser={loginUser} initialUserId={loginUser?.id} onLogout={onLogout}>
              <MainLayout />
            </AppProvider>
          ) : (
            <Navigate to="/login" replace state={{ from: location }} />
          )
        }
      >
        <Route path={ROUTES.dashboard} element={<PermissionGate module="dashboard"><Dashboard /></PermissionGate>} />
        <Route path={ROUTES.clients} element={<PermissionGate module="clients"><ClientsManager /></PermissionGate>} />
        <Route path={ROUTES.projects} element={<PermissionGate module="projects"><ProjectsAndTasks /></PermissionGate>} />
        <Route path={ROUTES.tasks} element={<PermissionGate module="tasks"><ProjectsAndTasks /></PermissionGate>} />
        <Route path={ROUTES.invoices} element={<PermissionGate module="invoices"><InvoicesManager /></PermissionGate>} />
        <Route path={ROUTES.finance} element={<PermissionGate module="finance"><FinanceManager /></PermissionGate>} />
        <Route path={ROUTES.expenses} element={<PermissionGate module="expenses"><ExpensesManager /></PermissionGate>} />
        <Route path={ROUTES.retention} element={<PermissionGate module="retention"><RetentionEngine /></PermissionGate>} />
        <Route path={ROUTES.meetings} element={<PermissionGate module="meetings"><MeetingsCalendar /></PermissionGate>} />
        <Route path={ROUTES.leads} element={<PermissionGate module="leads"><LeadsPipeline /></PermissionGate>} />
        <Route path={ROUTES.team} element={<PermissionGate module="team"><TeamManager /></PermissionGate>} />
        <Route path={ROUTES.inbox} element={<PermissionGate module="inbox"><InboxManager /></PermissionGate>} />
        <Route path={ROUTES.settings} element={<PermissionGate module="settings"><SettingsManager /></PermissionGate>} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

/* ------------------------------------------------------------------ */
/*  App — root with auth gate + React Router                           */
/* ------------------------------------------------------------------ */
export const App: React.FC = () => {
  const [authChecked, setAuthChecked] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loginUser, setLoginUser] = useState<any>(null);
  const [loginError, setLoginError] = useState<string>('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [showOnboarding, setShowOnboarding] = useState(false);

  const handleForceLogout = useCallback((msg: string = 'Your session has expired. Please sign in again.') => {
    api.auth.logout().catch(() => {});
    clearToken();
    clearApiCache();
    try {
      localStorage.removeItem('retentio_user');
      localStorage.removeItem('retentio_active_user_id');
      localStorage.removeItem('retentio_onboarding_completed');
      localStorage.removeItem('retentio_onboarding_data');
      localStorage.removeItem('retentio_local_users');
    } catch {}
    setLoginUser(null);
    setIsLoggedIn(false);
    setLoginError(msg);
  }, []);

  // Listen for session expiry event from API calls
  React.useEffect(() => {
    const handleExpiredEvent = (e: any) => {
      const msg = e.detail?.message || 'Your session has expired. Please sign in again.';
      handleForceLogout(msg);
    };
    window.addEventListener('retentio_session_expired', handleExpiredEvent);
    return () => {
      window.removeEventListener('retentio_session_expired', handleExpiredEvent);
    };
  }, [handleForceLogout]);

  // Restore authenticated session from saved user on mount
  React.useEffect(() => {
    const savedUser = localStorage.getItem('retentio_user');
    if (savedUser) {
      try {
        const token = localStorage.getItem('retentio_token');
        if (!token) {
          // No valid auth token found — clear stale user state and prompt clean login
          localStorage.removeItem('retentio_user');
          setLoginUser(null);
          setIsLoggedIn(false);
          setAuthChecked(true);
          return;
        }

        const user = JSON.parse(savedUser);
        setLoginUser(user);
        setIsLoggedIn(true);

        // Verify session validity with backend /auth/me. A restored session is
        // never trusted blindly: an invalid or expired token forces a re-login.
        api.auth.me()
          .then((res) => {
            if (res?.user) {
              const mergedUser = {
                ...user,
                ...res.user,
                agencyId: res.user.agencyId || user.agencyId,
              };
              setLoginUser(mergedUser);
              try {
                localStorage.setItem('retentio_user', JSON.stringify(mergedUser));
              } catch {}
              const isOwnerAdmin = mergedUser.role === 'admin' || mergedUser.role === 'owner';
              const obKey = `retentio_onboarding_completed_${mergedUser.id}`;
              const onboardingDone = Boolean(mergedUser.onboardingCompleted) || localStorage.getItem(obKey) === 'true';
              if (onboardingDone) {
                try {
                  localStorage.setItem(obKey, 'true');
                } catch {}
              }
              setShowOnboarding(!onboardingDone && isOwnerAdmin);
            }
          })
          .catch((err: any) => {
            const msg = err?.message || '';
            if (/session has expired|unauthorized|invalid token/i.test(msg) || err?.status === 401) {
              handleForceLogout('Your session has expired. Please sign in again.');
            }
          });

        const obKey = `retentio_onboarding_completed_${user.id}`;
        const onboardingDone = Boolean(user.onboardingCompleted) || localStorage.getItem(obKey) === 'true';
        if (onboardingDone) {
          try {
            localStorage.setItem(obKey, 'true');
          } catch {}
        }
        const isOwnerAdmin = user.role === 'admin' || user.role === 'owner';
        if (!onboardingDone && isOwnerAdmin) {
          setShowOnboarding(true);
        } else {
          setShowOnboarding(false);
        }
      } catch (_) {
        clearToken();
        localStorage.removeItem('retentio_user');
        setLoginUser(null);
        setIsLoggedIn(false);
      }
    }
    setAuthChecked(true);
  }, [handleForceLogout]);

  // Proactively request native device notification permission when app opens / user is authenticated
  React.useEffect(() => {
    if (!isLoggedIn || !loginUser) return;
    if (!isNotificationSupported()) return;

    let mounted = true;
    const askPermission = async () => {
      if (!mounted) return;
      const perm = getNotificationPermission();
      if (perm === 'default') {
        try {
          await enableDeviceNotifications();
        } catch {}
      } else if (perm === 'granted') {
        getServiceWorkerRegistration().catch(() => {});
      }
    };

    // 1. Initial attempt shortly after application mounts (desktop browsers allow this)
    const timer = setTimeout(askPermission, 1200);

    // 2. Mobile gesture-fallback: Chrome on Android requires a user gesture to show the native system notification prompt
    const handleFirstGesture = () => {
      if (getNotificationPermission() === 'default') {
        askPermission();
      }
      window.removeEventListener('click', handleFirstGesture);
      window.removeEventListener('touchend', handleFirstGesture);
    };

    window.addEventListener('click', handleFirstGesture, { once: true });
    window.addEventListener('touchend', handleFirstGesture, { once: true });

    return () => {
      mounted = false;
      clearTimeout(timer);
      window.removeEventListener('click', handleFirstGesture);
      window.removeEventListener('touchend', handleFirstGesture);
    };
  }, [isLoggedIn, loginUser]);

  const handleOnboardingComplete = useCallback((data: any) => {
    localStorage.setItem('retentio_onboarding_data', JSON.stringify(data));

    // Persist to database so incognito / new devices never show onboarding again
    api.auth.completeOnboarding().catch(() => {});
    setLoginUser((prev: any) => {
      if (!prev) return prev;
      try {
        localStorage.setItem(`retentio_onboarding_completed_${prev.id}`, 'true');
      } catch {}
      const updated = { ...prev, onboardingCompleted: true };
      try {
        localStorage.setItem('retentio_user', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (data.theme === 'dark') {
      document.documentElement.classList.add('dark');
      localStorage.setItem('retentio_theme', 'dark');
    } else if (data.theme === 'light') {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('retentio_theme', 'light');
    } else {
      const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.classList.toggle('dark', isDark);
      localStorage.removeItem('retentio_theme');
    }

    if (data.dashboardLayout) {
      localStorage.setItem('retentio_dashboard_layout', data.dashboardLayout);
    }
    if (data.dashboardFocus) {
      localStorage.setItem('retentio_dashboard_focus', data.dashboardFocus);
    }

    if (data.currency) {
      localStorage.setItem('retentio_currency', data.currency);
      localStorage.setItem('retentio_currency_symbol', data.currencySymbol || '₹');
    }

    // Sync onboarding selections to backend platform settings
    api.settings.update({
      currency: data.currency,
      currencySymbol: data.currencySymbol,
      industry: data.industry,
      teamSize: data.teamSize,
      goals: data.goals,
      dashboardLayout: data.dashboardLayout,
      dashboardFocus: data.dashboardFocus,
    }).catch(() => {});

    if (data.role || data.industry) {
      const roleLabel = data.roleLabel || (data.role === 'owner' ? 'Agency Owner' : data.role);
      const nextDesignation = `${roleLabel}${data.industry ? ` · ${data.industry}` : ''}`;
      if (loginUser?.id) {
        api.users.update(loginUser.id, { designation: nextDesignation }).catch(() => {});
      }
      setLoginUser((prev: any) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          designation: nextDesignation,
          industry: data.industry || prev.industry,
        };
        try { localStorage.setItem('retentio_user', JSON.stringify(updated)); } catch {}
        return updated;
      });
    }

    window.dispatchEvent(new CustomEvent('retentio_preferences_updated', { detail: data }));
    setShowOnboarding(false);
  }, [loginUser?.id]);

  const handleOnboardingSkip = useCallback(() => {
    api.auth.completeOnboarding().catch(() => {});
    setLoginUser((prev: any) => {
      if (!prev) return prev;
      try {
        localStorage.setItem(`retentio_onboarding_completed_${prev.id}`, 'true');
      } catch {}
      const updated = { ...prev, onboardingCompleted: true };
      try {
        localStorage.setItem('retentio_user', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setShowOnboarding(false);
  }, []);

  const handleLogin = async (
    credentials: { email: string; password: string; agencyId?: string; portalType?: 'company' | 'employee'; stayLoggedIn?: boolean } | string,
    passwordArg?: string
  ) => {
    setLoginError('');
    setLoginLoading(true);
    clearApiCache();

    try {
      const stayLoggedIn = typeof credentials === 'string' ? true : credentials.stayLoggedIn !== false;
      const payload = typeof credentials === 'string'
        ? { email: credentials.trim().toLowerCase(), password: passwordArg || '', stayLoggedIn: true }
        : {
            ...credentials,
            email: credentials.email.trim().toLowerCase(),
            stayLoggedIn,
          };

      const res = await api.auth.login(payload);
      if (res && res.user) {
        if (res.token) {
          setToken(res.token, stayLoggedIn);
        }
        localStorage.setItem('retentio_user', JSON.stringify(res.user));
        setLoginUser(res.user);
        setIsLoggedIn(true);
        const isOwnerAdmin = res.user.role === 'admin' || res.user.role === 'owner';
        const obKey = `retentio_onboarding_completed_${res.user.id}`;
        const onboardingDone = Boolean(res.user.onboardingCompleted) || localStorage.getItem(obKey) === 'true';
        if (onboardingDone) {
          try {
            localStorage.setItem(obKey, 'true');
          } catch {}
        }
        setShowOnboarding(!onboardingDone && isOwnerAdmin);
        return;
      }
    } catch (err: any) {
      const msg = err?.message || '';
      if (/does not belong to the selected company/i.test(msg)) {
        setLoginError(msg);
      } else if (/reserved for Agency \/ Company owners/i.test(msg)) {
        setLoginError(msg);
      } else if (/invalid email or password|invalid credentials|incorrect password/i.test(msg)) {
        setLoginError('Invalid email or password. check your credentials');
      } else {
        setLoginError(msg || 'Invalid email or password. check your credentials');
      }
      return;
    } finally {
      setLoginLoading(false);
    }

    setLoginError('Invalid email or password. check your credentials');
  };

  const handleLogout = useCallback(() => {
    api.auth.logout().catch(() => {});
    clearToken();
    clearApiCache();
    try {
      localStorage.removeItem('retentio_user');
      localStorage.removeItem('retentio_token');
      localStorage.removeItem('retentio_active_user_id');
      localStorage.removeItem('retentio_onboarding_completed');
      localStorage.removeItem('retentio_onboarding_data');
      localStorage.removeItem('retentio_local_users');
    } catch {}
    setLoginUser(null);
    setIsLoggedIn(false);
    setLoginError('');
  }, []);

  if (!authChecked) return <Splash />;

  return (
    <BrowserRouter>
      <ScrollToTop />
      <GlobalTooltipLayer />
      <ErrorBoundary>
        <AppRoutes
          isLoggedIn={isLoggedIn}
          loginUser={loginUser}
          loginError={loginError}
          loginLoading={loginLoading}
          onLogin={handleLogin}
          onLogout={handleLogout}
          onClearError={() => setLoginError('')}
        />
      </ErrorBoundary>

      {showOnboarding && loginUser && (loginUser.role === 'admin' || loginUser.role === 'owner') && (
        <OnboardingWizard
          userName={loginUser.name || 'there'}
          userCompany={loginUser.company || loginUser.email || 'your workspace'}
          onComplete={handleOnboardingComplete}
          onSkip={handleOnboardingSkip}
        />
      )}
    </BrowserRouter>
  );
};

export default App;

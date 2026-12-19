import { useEffect, useState } from 'react';
import {
  BookOpenCheck,
  CalendarDays,
  ChartNoAxesColumn,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sun,
  MessageSquare,
  RefreshCw,
  Settings,
  Shield,
  UserRound,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { SchoolSetupPage } from './SchoolSetupPage';
import { SchoolSettingsPage } from './SchoolSettingsPage';
import { SchoolReportsPage } from './SchoolReportsPage';
import { SchoolAcademicReports } from './SchoolAcademicReports';
import { SchoolResourcePage } from './SchoolResourcePage';
import { SchoolFeesPage } from './SchoolFeesPage';
import { SchoolDashboardPage } from './SchoolDashboardPage';
import { SchoolFeedbackPage } from './SchoolFeedbackPage';
import { SchoolSubscriptionPaymentPage } from './SchoolSubscriptionPaymentPage';
import { SchoolSubscriptionPage, type SchoolPlan } from './SchoolSubscriptionPage';
import { AdmissionPage } from './AdmissionPage';
import { StudentsPage } from './StudentsPage';
import { SchoolSyncPage } from './SchoolSyncPage';
import { UserManagementPage } from './UserManagementPage';
import { SchoolLoginPage } from './SchoolLoginPage';
import { SchoolDeviceActivation } from './SchoolDeviceActivation';
import {
  hasSchoolPermission,
  SchoolAccessDenied,
  SCHOOL_PAGE_PERMISSIONS,
  SchoolAuthProvider,
  SchoolAuthenticationGuard,
  SchoolPermissionGuard,
  useSchoolAuth,
} from './school-auth';
import {
  companyApi,
  schoolFeedbackApi,
  schoolSetupApi,
  schoolSyncApi,
  type SchoolSyncStatus,
} from '../../renderer/api';
import { applySchoolAppearance, readPersonalTheme, setPersonalTheme } from './school-appearance';
import './school-dark-theme.css';
import { ProductLogo } from '../../renderer/ProductLogo';

const schoolNavigation = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Students', icon: Users },
  { label: 'Admissions', icon: UserRound },
  { label: 'Teachers & Staff', icon: GraduationCap },
  { label: 'School Fees', icon: CreditCard },
  { label: 'Attendance', icon: ClipboardCheck },
  { label: 'Academic Reports', icon: GraduationCap },
  { label: 'Examinations', icon: BookOpenCheck },
  { label: 'Timetable', icon: CalendarDays },
  { label: 'Reports', icon: ChartNoAxesColumn },
];
const adminNavigation = [
  { label: 'School Setup', icon: Settings },
  { label: 'User Management', icon: Shield },
  { label: 'Settings', icon: Settings },
  { label: 'Cloud Sync', icon: RefreshCw },
  { label: 'Feedback & Support', icon: MessageSquare },
  { label: 'Subscription', icon: CreditCard },
];

export function SchoolManagementApp() {
  return (
    <SchoolAuthProvider>
      <SchoolManagementShell />
    </SchoolAuthProvider>
  );
}

function SchoolManagementShell() {
  const {
    identity,
    owner,
    staff,
    error: authError,
    restoring,
    authenticateOwner,
    authenticateStaff,
    updateStaffSession,
    signOut,
    retryRestore,
    clearError,
  } = useSchoolAuth();
  const [selectedPlan, selectPlan] = useState<SchoolPlan | null>(null);
  const [active, setActive] = useState('School Login');
  const [examinationInitialTab, setExaminationInitialTab] = useState<'exams' | 'results'>('exams');
  const [openClassAssessment, setOpenClassAssessment] = useState(false);
  useEffect(() => {
    if (active !== 'Subscription') selectPlan(null);
  }, [active]);
  const [ownerRequired, setOwnerRequired] = useState(false);
  const [networkOnline, setNetworkOnline] = useState(navigator.onLine);
  const [syncStatus, setSyncStatus] = useState<SchoolSyncStatus | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [setupComplete, setSetupComplete] = useState(false);
  const [activationVerifiedToken, setActivationVerifiedToken] = useState('');
  const activationSession = staff || owner;
  const activationPending = Boolean(setupComplete && activationSession && activationVerifiedToken !== activationSession.token);
  const [initialized, setInitialized] = useState(false);
  const [initializationError, setInitializationError] = useState('');
  const [initializationAttempt, setInitializationAttempt] = useState(0);
  const [setupNotice, setSetupNotice] = useState('');
  const [deniedMessage, setDeniedMessage] = useState('');
  const [appearanceError, setAppearanceError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState(readPersonalTheme);
  useEffect(() => { setPersonalTheme(theme); }, [theme]);

  useEffect(() => {
    const update = () => setNetworkOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    let active = true;
    companyApi
      .get()
      .then((company) => {
        if (!active) return;
        if (company) applySchoolAppearance(company);
        else setAppearanceError('Saved workspace appearance is unavailable.');
      })
      .catch((reason: unknown) => {
        if (active) {
          setAppearanceError(
            reason instanceof Error
              ? `Unable to load workspace appearance: ${reason.message}`
              : 'Unable to load workspace appearance.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadAccess = async () => {
      try {
        const status = await schoolSetupApi.status();
        if (!active) return;
        setOwnerRequired(status.ownerRequired);
        setSetupComplete(status.setupComplete);
        setInitializationError('');
      } catch (reason) {
        if (active) {
          setInitializationError(
            reason instanceof Error
              ? `Unable to initialize School Management: ${reason.message}`
              : 'Unable to initialize School Management. Check the local service.',
          );
        }
      } finally {
        if (active) setInitialized(true);
      }
    };
    void loadAccess();
    return () => {
      active = false;
    };
  }, [initializationAttempt]);

  useEffect(() => {
    if (!initialized || restoring) return;
    // Authentication and activation transitions invalidate previous navigation notices.
    setDeniedMessage('');
    setSetupNotice('');
    if (!setupComplete) {
      setActive(ownerRequired && !identity ? 'School Login' : 'School Setup');
      return;
    }
    if (!identity) {
      setActive('School Login');
      return;
    }
    setActive(activationPending ? 'Device Activation' : 'Dashboard');
  }, [identity, initialized, ownerRequired, restoring, setupComplete, activationPending]);

  useEffect(() => {
    if (!identity) {
      setSyncStatus(null);
      return undefined;
    }
    let active = true;
    schoolSyncApi
      .status()
      .then((status) => {
        if (active) setSyncStatus(status);
      })
      .catch((reason: unknown) => {
        if (active) {
          setSyncMessage(
            reason instanceof Error
              ? `Synchronization status unavailable: ${reason.message}`
              : 'Synchronization status unavailable.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [identity]);

  useEffect(() => {
    if (!identity || !networkOnline || activationPending || !setupComplete) return undefined;
    let cancelled = false;
    let inFlight = false;
    const synchronize = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const result = await schoolSyncApi.run();
        if (!cancelled) {
          setSyncStatus(result);
          setSyncMessage(result.message ?? result.syncState);
          window.dispatchEvent(new Event('school:sync-complete'));
        }
      } catch (reason) {
        if (!cancelled)
          setSyncMessage(
            reason instanceof Error
              ? reason.message
              : 'Automatic sync could not run.',
          );
      } finally {
        inFlight = false;
      }
    };
    void synchronize();
    const timer = window.setInterval(() => void synchronize(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [identity, networkOnline, activationPending, setupComplete]);
  useEffect(() => {
    if (
      !identity ||
      !hasSchoolPermission(
        identity,
        SCHOOL_PAGE_PERMISSIONS['Feedback & Support'],
      )
    ) {
      return undefined;
    }
    let reporting = false;
    const report = (message: string, component: string) => {
      const clean = message.trim().slice(0, 1000);
      if (!clean || reporting || clean.includes('ResizeObserver loop')) return;
      reporting = true;
      void schoolFeedbackApi
        .reportDiagnostic({
          title: 'School Management application error',
          message: clean,
          severity: 'HIGH',
          component,
        })
        .catch(() => undefined)
        .finally(() => {
          reporting = false;
        });
    };
    const onError = (event: ErrorEvent) =>
      report(
        event.message || 'Unexpected School Management renderer error',
        'School Management renderer',
      );
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      report(
        reason instanceof Error
          ? `${reason.name}: ${reason.message}`
          : 'Unhandled School Management operation failure',
        'School Management async operation',
      );
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, [identity]);

  const syncNow = async () => {
    setSyncBusy(true);
    setSyncMessage('');
    try {
      const result = await schoolSyncApi.run();
      setSyncStatus(result);
      setSyncMessage(result.message ?? result.syncState);
      window.dispatchEvent(new Event('school:sync-complete'));
    } catch (reason) {
      setSyncMessage(
        reason instanceof Error ? reason.message : 'Sync could not run.',
      );
    } finally {
      setSyncBusy(false);
    }
  };
  const navigate = (
    label: string,
    setupJustCompleted = false,
    examinationTab: 'exams' | 'results' = 'exams',
  ) => {
    const permittedPages = new Set([
      ...schoolNavigation.map((item) => item.label),
      ...adminNavigation.map((item) => item.label),
    ]);
    if (label === 'School Login') {
      setActive('School Login');
      setSetupNotice('');
      setDeniedMessage('');
      setSidebarOpen(false);
      return;
    }
    if (!permittedPages.has(label) && label !== 'Device Activation') {
      setDeniedMessage('That School Management page is not available.');
      setSidebarOpen(false);
      return;
    }
    if (!initialized || restoring) {
      setSetupNotice('School Management is still validating access.');
      setSidebarOpen(false);
      return;
    }
    if (
      activationPending &&
      label !== 'Device Activation'
    ) {
      setActive('Device Activation');
      setSidebarOpen(false);
      return;
    }
    if (ownerRequired && !identity) {
      setSetupNotice('Sign in to continue.');
      setDeniedMessage('');
      setActive('School Login');
      setSidebarOpen(false);
      return;
    }
    if (!owner && staff && label === 'Cloud Sync') {
      setDeniedMessage(
        'Owner authentication is required for this administrative area.',
      );
      setSidebarOpen(false);
      return;
    }
    const permission = SCHOOL_PAGE_PERMISSIONS[label];
    if (identity && permission && !hasSchoolPermission(identity, permission)) {
      setDeniedMessage(
        `Your school role does not grant ${permission.replace(/_/g, ' ')} access.`,
      );
      setSidebarOpen(false);
      return;
    }
    if (
      !setupComplete &&
      !setupJustCompleted &&
      [
        'Dashboard',
        'Students',
        'Admissions',
        'Teachers & Staff',
        'School Fees',
        'Attendance',
        'Academic Reports',
        'Examinations',
        'Timetable',
        'Reports',
      ].includes(label)
    ) {
      setActive('School Setup');
      setSetupNotice('Complete School Setup before opening operational pages.');
      setSidebarOpen(false);
      return;
    }
    if (!identity && label !== 'School Setup') {
      setDeniedMessage('');
      setSetupNotice('Sign in to continue.');
      setActive('School Login');
      setSidebarOpen(false);
      return;
    }
    setSetupNotice('');
    setDeniedMessage('');
    if (label === 'Examinations') setExaminationInitialTab(examinationTab);
    if (label === 'Academic Reports') setOpenClassAssessment(false);
    setActive(label);
    setSidebarOpen(false);
  };

  const signOutAndReturnToLogin = async () => {
    await signOut();
    navigate('School Login');
  };
  const dashboardPermissionByResource: Record<string, string> = {
    students: 'students_view',
    admissions: 'admissions_view',
    teachers: 'teachers_view',
    fees: 'school_fees_view',
    attendance: 'attendance_view',
    examinations: 'examinations_view',
    'exam-results': 'examinations_view',
    timetable: 'timetable_view',
  };
  const visibleDashboardResources = Object.entries(
    dashboardPermissionByResource,
  )
    .filter(([, permission]) => hasSchoolPermission(identity, permission))
    .map(([resource]) => resource);

  return (
    <div className="school-app-shell">
      <aside className={`school-app-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="school-app-brand">
          <ProductLogo className="school-app-brand-logo" />
          <div>
            <strong>
              Yenkasa
              <br />
              BusinessSuite
            </strong>
            <small>School Management</small>
          </div>
        </div>
        <nav aria-label="School Management navigation">
          {schoolNavigation
            .filter(
              ({ label }) =>
                !identity ||
                hasSchoolPermission(
                  identity,
                  SCHOOL_PAGE_PERMISSIONS[label] ?? '',
                ),
            )
            .map(({ label, icon: Icon }) => (
              <button
                key={label}
                type="button"
                className={active === label ? 'active' : ''}
                onClick={() => navigate(label)}
              >
                <Icon size={20} />
                <span>{label}</span>
              </button>
            ))}
          <div className="school-app-nav-divider" />
          <div className="school-app-nav-caption">
            ADMINISTRATION & SETTINGS
          </div>
          {adminNavigation
            .filter(({ label }) => {
              if (!identity) return true;
              if (label === 'Cloud Sync') {
                return identity.kind === 'owner';
              }
              const permission = SCHOOL_PAGE_PERMISSIONS[label];
              return !permission || hasSchoolPermission(identity, permission);
            })
            .map(({ label, icon: Icon }) => (
              <button
                key={label}
                type="button"
                className={active === label ? 'active' : ''}
                onClick={() => navigate(label)}
              >
                <Icon size={20} />
                <span>{label}</span>
              </button>
            ))}
        </nav>
        <div className="school-app-sidebar-status">
          <span
            className={
              networkOnline ? 'status-dot online' : 'status-dot offline'
            }
          />
          {networkOnline ? 'System Online' : 'Offline mode'}
          <small>
            {syncStatus?.cloudConfigured
              ? `${syncStatus.pendingCount} pending - ${syncStatus.syncState}`
              : <>{syncStatus?.pendingCount ?? '...'} <span>queued - cloud sync not configured</span></>}
          </small>
        </div>
      </aside>
      <main className="school-app-main">
        <header className="school-app-topbar">
          <button
            type="button"
            className="school-app-menu"
            aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setSidebarOpen((value) => !value)}
          >
            {sidebarOpen ? <X /> : <Menu />}
          </button>
          <div>
            <strong>
              {active === 'School Login' ? 'School Management' : active}
            </strong>
            <small>YenkasaBusinessSuite - School workspace</small>
          </div>
          <div className="school-app-top-actions">
            <button type="button" className="school-theme-toggle" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} aria-pressed={theme === 'dark'} onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              {theme === 'dark' ? 'Light mode' : 'Dark mode'}
            </button>
            <span>
              {networkOnline ? <Wifi size={16} /> : <WifiOff size={16} />}
              {networkOnline ? 'Online' : 'Offline'}
            </span>
            {!identity && initialized && !restoring && (
              <button type="button" onClick={() => navigate('School Login')}>Sign in</button>
            )}
            {identity && (
              <span
                className="school-app-user-identity"
                aria-label="Signed-in account"
              >
                <strong>
                  {identity.kind === 'owner'
                    ? identity.session.fullName
                    : identity.session.fullName}
                </strong>
                <small>
                  {identity.kind === 'owner'
                    ? 'Owner'
                    : identity.session.role.replace(/_/g, ' ')}
                </small>
              </span>
            )}
            {(owner || staff) && (
              <button
                type="button"
                disabled={syncBusy || !networkOnline}
                onClick={() => void syncNow()}
                title={syncMessage || 'Synchronize school records'}
              >
                <RefreshCw
                  size={15}
                  className={syncBusy ? 'school-sync-spin' : ''}
                />
                {syncBusy
                  ? 'Syncing...'
                  : `Sync${syncStatus?.pendingCount ? ` (${syncStatus.pendingCount})` : ''}`}
              </button>
            )}
            {(owner || staff) && (
              <button
                type="button"
                onClick={() => void signOutAndReturnToLogin()}
              >
                <LogOut size={16} /> Sign out
              </button>
            )}
          </div>
        </header>
        {authError && identity && (
          <div className="school-setup-gate-notice" role="alert">
            {authError}
            <button type="button" onClick={clearError}>
              Dismiss
            </button>
          </div>
        )}
        {appearanceError && (
          <div className="school-setup-gate-notice" role="status">
            {appearanceError}
            <button type="button" onClick={() => setAppearanceError('')}>
              Dismiss
            </button>
          </div>
        )}
        <section className="school-app-content">
          {initializationError ? (
            <div className="school-initialization-error" role="alert">
              <SchoolAccessDenied message={initializationError} />
              <button
                type="button"
                onClick={() => {
                  setInitialized(false);
                  setInitializationError('');
                  setInitializationAttempt((attempt) => attempt + 1);
                }}
              >
                Retry initialization
              </button>
            </div>
          ) : !initialized || restoring ? (
            <div className="um-empty" role="status">
              {restoring
                ? 'Validating saved school session...'
                : 'Initializing School Management...'}
            </div>
          ) : deniedMessage && identity ? (
            <SchoolAccessDenied message={deniedMessage} />
          ) : setupNotice && identity && active !== 'School Setup' && active !== 'School Login' ? (
            <SchoolAccessDenied message={setupNotice} />
          ) : (active === 'Device Activation' || activationPending) && activationSession ? (
            <SchoolDeviceActivation
              session={activationSession}
              onActivated={() => {
                setActivationVerifiedToken(activationSession.token);
                if (staff) updateStaffSession({ ...staff, deviceActivationRequired: false });
                setActive('Dashboard');
              }}
              onLogout={() => void signOutAndReturnToLogin()}
            />
          ) : active === 'School Setup' &&
            (!ownerRequired ||
              owner ||
              hasSchoolPermission(identity, 'school_setup_view')) ? (
            <>
              {setupNotice && <SchoolAccessDenied message={setupNotice} />}
              {ownerRequired ? (
                <SchoolAuthenticationGuard>
                  <SchoolPermissionGuard permission="school_setup_view">
                    <SchoolSetupPage
                      ownerRequired={ownerRequired}
                      onOwnerCreated={(session) => {
                        void authenticateOwner(session);
                        setOwnerRequired(true);
                      }}
                      onCancel={() =>
                        navigate(setupComplete ? 'Dashboard' : 'School Setup')
                      }
                      onComplete={() => {
                        setSetupComplete(true);
                        setSetupNotice('');
                        setActivationVerifiedToken('');
                        setActive('Device Activation');
                      }}
                    />
                  </SchoolPermissionGuard>
                </SchoolAuthenticationGuard>
              ) : (
                <SchoolSetupPage
                  ownerRequired={ownerRequired}
                  onOwnerCreated={(session) => {
                    void authenticateOwner(session);
                    setOwnerRequired(true);
                  }}
                  onCancel={() =>
                    navigate(setupComplete ? 'Dashboard' : 'School Setup')
                  }
                  onComplete={() => {
                    setSetupComplete(true);
                    setSetupNotice('');
                    setActivationVerifiedToken('');
                        setActive('Device Activation');
                  }}
                />
              )}
            </>
          ) : active === 'School Login' ||
            (!identity && active !== 'School Setup') ? (
            <div className="school-login-wrap">
              <SchoolLoginPage
                message={authError || setupNotice}
                onOwnerAuthenticated={(session) => {
                  setDeniedMessage('');
                  setSetupNotice('');
                  void authenticateOwner(session);
                }}
                onStaffAuthenticated={async (session) => {
                  setDeniedMessage('');
                  setSetupNotice('');
                  await authenticateStaff(session);
                }}
              />
              {authError.includes('could not be validated') && (
                <button type="button" onClick={retryRestore}>
                  Retry session validation
                </button>
              )}
            </div>
          ) : active === 'Settings' ? (
            <SchoolPermissionGuard permission="admissions_view">
              <SchoolSettingsPage
                onCloudSaved={() => {
                  void schoolSyncApi
                    .status()
                    .then(setSyncStatus)
                    .catch((reason: unknown) =>
                      setSyncMessage(
                        reason instanceof Error
                          ? reason.message
                          : 'Unable to refresh synchronization status.',
                      ),
                    );
                  navigate('Settings');
                }}
              />
            </SchoolPermissionGuard>
          ) : active === 'Feedback & Support' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="school_feedback_access">
                <SchoolFeedbackPage />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'Subscription' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="owner_settings">
                {selectedPlan ? (
                  <SchoolSubscriptionPaymentPage plan={selectedPlan} onBack={() => selectPlan(null)} />
                ) : (
                  <SchoolSubscriptionPage onChoose={selectPlan} />
                )}
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'Cloud Sync' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="owner_settings">
                <SchoolSyncPage
                  online={networkOnline}
                  onStatus={setSyncStatus}
                />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'Admissions' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="admissions_view">
                <AdmissionPage />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'Students' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="students_view">
                <StudentsPage
                  onNewAdmission={() => navigate('Admissions')}
                  onNavigate={(module) => navigate(module)}
                />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'User Management' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="school_users_manage">
                <UserManagementPage />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'School Fees' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="school_fees_view">
                <SchoolFeesPage />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'Dashboard' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="school_dashboard_view">
                <SchoolDashboardPage
                  onNavigate={(destination) => {
                    if (destination === 'Scores') {
                      navigate('Examinations', false, 'results');
                    } else {
                      navigate(destination);
                    }
                  }}
                />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'Academic Reports' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="school_academic_reports_access">
                <SchoolAcademicReports initialTab={openClassAssessment ? 'class' : undefined} />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : active === 'Reports' ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard permission="school_reports_view">
                <SchoolReportsPage resources={visibleDashboardResources} />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : [
              'Teachers & Staff',
              'Attendance',
              'Examinations',
              'Timetable',
              'Reports',
            ].includes(active) ? (
            <SchoolAuthenticationGuard>
              <SchoolPermissionGuard
                permission={SCHOOL_PAGE_PERMISSIONS[active] ?? 'reports_view'}
              >
                <SchoolResourcePage
                  visibleResources={visibleDashboardResources}
                  permissions={
                    identity?.kind === 'staff'
                      ? identity.session.permissions
                      : []
                  }
                  isOwner={identity?.kind === 'owner'}
                  initialTab={examinationInitialTab}
                  onOpenAssessment={() => { navigate('Academic Reports'); setOpenClassAssessment(true); }}
                  module={
                    active as
                      | 'Dashboard'
                      | 'Students'
                      | 'Admissions'
                      | 'Teachers & Staff'
                      | 'Attendance'
                      | 'Examinations'
                      | 'Timetable'
                      | 'Reports'
                  }
                />
              </SchoolPermissionGuard>
            </SchoolAuthenticationGuard>
          ) : (
            <section className="school-module-coming">
              <div>
                <GraduationCap size={30} />
              </div>
              <h1>{active}</h1>
              <p>
                This administrative area is not included in the School Setup and
                student examination workflow validation.
              </p>
              <span>Not yet implemented</span>
              {active !== 'School Setup' && (
                <button type="button" onClick={() => navigate('School Setup')}>
                  Open School Setup
                </button>
              )}
            </section>
          )}
        </section>
      </main>
      <button
        type="button"
        className={`school-sidebar-backdrop ${sidebarOpen ? 'visible' : ''}`}
        aria-label="Close navigation"
        onClick={() => setSidebarOpen(false)}
      />
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  BookOpenCheck, CalendarDays, ChartNoAxesColumn, ClipboardCheck, CreditCard, GraduationCap,
  LayoutDashboard, LogOut, Menu, MessageSquare, RefreshCw, Settings, Shield, UserRound, Users, Wifi, WifiOff,
  X,
} from 'lucide-react';
import type { OwnerSession } from '@yenkasa/contracts';
import { CloudDatabaseSetupPage } from '../../renderer/CloudDatabaseSetupPage';
import { OwnerLoginPage } from '../../renderer/OwnerLoginPage';
import { SchoolSetupPage } from './SchoolSetupPage';
import { SchoolResourcePage } from './SchoolResourcePage';
import { SchoolFeedbackPage } from './SchoolFeedbackPage';
import { AdmissionPage } from './AdmissionPage';
import { ownerApi, schoolFeedbackApi, schoolSetupApi, schoolSyncApi, type SchoolSyncStatus } from '../../renderer/api';

const schoolNavigation = [
  { label: 'Dashboard', icon: LayoutDashboard },
  { label: 'Students', icon: Users },
  { label: 'Admissions', icon: UserRound },
  { label: 'Teachers & Staff', icon: GraduationCap },
  { label: 'School Fees', icon: CreditCard },
  { label: 'Attendance', icon: ClipboardCheck },
  { label: 'Examinations', icon: BookOpenCheck },
  { label: 'Timetable', icon: CalendarDays },
  { label: 'Reports', icon: ChartNoAxesColumn },
];
const adminNavigation = [
  { label: 'School Setup', icon: Settings },
  { label: 'User Management', icon: Shield },
  { label: 'Settings', icon: Settings },
  { label: 'Feedback & Support', icon: MessageSquare },
];

export function SchoolManagementApp({
  ownerSession,
  onAuthenticated,
  onLogout,
}: {
  ownerSession: OwnerSession | null;
  onAuthenticated: (session: OwnerSession) => void;
  onLogout: () => void;
}) {
  const [active, setActive] = useState('School Setup');
  const [owner, setOwner] = useState(ownerSession);
  const [ownerRequired, setOwnerRequired] = useState(false);
  const [networkOnline, setNetworkOnline] = useState(navigator.onLine);
  const [syncStatus, setSyncStatus] = useState<SchoolSyncStatus | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [setupComplete, setSetupComplete] = useState(false);
  const [setupNotice, setSetupNotice] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => { setOwner(ownerSession); }, [ownerSession]);
  useEffect(() => {
    const update = () => setNetworkOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    const loadAccess = async () => {
      try {
        const account = await ownerApi.status();
        setOwnerRequired(account.passwordSet);
        let setup;
        try { setup = await schoolSetupApi.get(); }
        catch (error) {
          if (account.passwordSet) {
            sessionStorage.removeItem('yenkasa-owner-session');
            sessionStorage.removeItem('yenkasa-owner-session-data');
            setOwner(null); setActive('School Login'); return;
          }
          throw error;
        }
        const completed = setup.profile?.setupStatus === 'COMPLETED';
        setSetupComplete(completed);
        if (account.passwordSet && !ownerSession) { setActive('School Login'); return; }
        setActive(completed ? 'Dashboard' : 'School Setup');
      } catch { /* setup remains locally reachable so first-run errors are actionable */ }
    };
    void loadAccess();
    void schoolSyncApi.status().then(setSyncStatus).catch(() => setSyncStatus(null));
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, [ownerSession]);

  useEffect(() => {
    if (!owner) return undefined;
    let reporting = false;
    const report = (message: string, component: string) => {
      const clean = message.trim().slice(0, 1000);
      if (!clean || reporting || clean.includes('ResizeObserver loop')) return;
      reporting = true;
      void schoolFeedbackApi.reportDiagnostic({ title: 'School Management application error', message: clean, severity: 'HIGH', component })
        .catch(() => undefined)
        .finally(() => { reporting = false; });
    };
    const onError = (event: ErrorEvent) => report(event.message || 'Unexpected School Management renderer error', 'School Management renderer');
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      report(reason instanceof Error ? `${reason.name}: ${reason.message}` : 'Unhandled School Management operation failure', 'School Management async operation');
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onUnhandledRejection); };
  }, [owner]);

  const signOut = () => { onLogout(); setOwner(null); setActive('School Login'); };
  const syncNow = async () => {
    setSyncBusy(true); setSyncMessage('');
    try { const result = await schoolSyncApi.run(); setSyncStatus(result); setSyncMessage(result.message ?? result.syncState); }
    catch (reason) { setSyncMessage(reason instanceof Error ? reason.message : 'Sync could not run.'); }
    finally { setSyncBusy(false); }
  };
  const navigate = (label: string) => {
    if (!setupComplete && ['Dashboard','Students','Admissions','Teachers & Staff','School Fees','Attendance','Examinations','Timetable','Reports'].includes(label)) {
      setActive('School Setup'); setSetupNotice('Complete School Setup before opening operational pages.'); setSidebarOpen(false); return;
    }
    setSetupNotice('');
    if (label !== 'School Setup' && label !== 'Settings' && !owner) setActive('School Login');
    else setActive(label);
    setSidebarOpen(false);
  };

  return <div className="school-app-shell">
    <aside className={`school-app-sidebar ${sidebarOpen ? 'open' : ''}`}>
      <div className="school-app-brand"><div className="school-app-brand-icon"><GraduationCap size={36} /></div><div><strong>Yenkasa<br />BusinessSuite</strong><small>School Management</small></div></div>
      <nav aria-label="School Management navigation">
        {schoolNavigation.map(({ label, icon: Icon }) => <button key={label} type="button" className={active === label ? 'active' : ''} onClick={() => navigate(label)}><Icon size={20} /><span>{label}</span></button>)}
        <div className="school-app-nav-divider" />
        <div className="school-app-nav-caption">ADMINISTRATION</div>
        {adminNavigation.map(({ label, icon: Icon }) => <button key={label} type="button" className={active === label ? 'active' : ''} onClick={() => navigate(label)}><Icon size={20} /><span>{label}</span></button>)}
      </nav>
      <div className="school-app-sidebar-status"><span className={networkOnline ? 'status-dot online' : 'status-dot offline'} />{networkOnline ? 'System Online' : 'Offline mode'}<small>{syncStatus?.cloudConfigured ? `${syncStatus.pendingCount} pending · ${syncStatus.syncState}` : `${syncStatus?.pendingCount ?? '…'} queued · cloud sync not configured`}</small></div>
    </aside>
    <main className="school-app-main">
      <header className="school-app-topbar"><button type="button" className="school-app-menu" aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setSidebarOpen((value) => !value)}>{sidebarOpen ? <X /> : <Menu />}</button><div><strong>{active === 'School Login' ? 'School Management' : active}</strong><small>YenkasaBusinessSuite · School workspace</small></div><div className="school-app-top-actions"><span>{networkOnline ? <Wifi size={16} /> : <WifiOff size={16} />}{networkOnline ? 'Online' : 'Offline'}</span>{owner && <button type="button" disabled={syncBusy || !networkOnline} onClick={() => void syncNow()} title={syncMessage || 'Synchronize school records'}><RefreshCw size={15} className={syncBusy ? 'school-sync-spin' : ''} />{syncBusy ? 'Syncing…' : `Sync${syncStatus?.pendingCount ? ` (${syncStatus.pendingCount})` : ''}`}</button>}{owner && <button type="button" onClick={signOut}><LogOut size={16} /> Sign out</button>}</div></header>
      <section className="school-app-content">
        {active === 'School Setup' && (!ownerRequired || owner) ? <><SchoolSetupPage ownerRequired={ownerRequired} onOwnerCreated={(session) => { setOwner(session); setOwnerRequired(true); onAuthenticated(session); }} onCancel={() => setActive(setupComplete ? 'Dashboard' : 'School Setup')} onComplete={() => { setSetupComplete(true); setSetupNotice(''); setActive('Dashboard'); }} />{setupNotice && <div className="school-setup-gate-notice" role="status">{setupNotice}</div>}</>
          : active === 'School Login' || (!owner && active !== 'School Setup') ? <div className="school-login-wrap"><OwnerLoginPage variant="school" onAuthenticated={(session) => { setOwner(session); onAuthenticated(session); setActive(setupComplete ? 'Dashboard' : 'School Setup'); }} /></div>
          : active === 'Settings' ? <CloudDatabaseSetupPage onSaved={() => { void schoolSyncApi.status().then(setSyncStatus); setActive('Settings'); }} />
          : active === 'Feedback & Support' ? <SchoolFeedbackPage />
          : active === 'Admissions' ? <AdmissionPage />
          : (['Dashboard', 'Students', 'Teachers & Staff', 'School Fees', 'Attendance', 'Examinations', 'Timetable', 'Reports'].includes(active))
            ? <SchoolResourcePage module={active as 'Dashboard' | 'Students' | 'Admissions' | 'Teachers & Staff' | 'School Fees' | 'Attendance' | 'Examinations' | 'Timetable' | 'Reports'} />
            : <section className="school-module-coming"><div><GraduationCap size={30} /></div><h1>{active}</h1><p>This administrative area is not included in the School Setup and student examination workflow validation.</p><span>Not yet implemented</span>{active !== 'School Setup' && <button type="button" onClick={() => setActive('School Setup')}>Open School Setup</button>}</section>}
      </section>
    </main>
    <button type="button" className={`school-sidebar-backdrop ${sidebarOpen ? 'visible' : ''}`} aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />
  </div>;
}

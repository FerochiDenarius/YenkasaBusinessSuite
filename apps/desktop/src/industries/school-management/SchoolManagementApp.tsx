import { useEffect, useState } from 'react';
import {
  BookOpenCheck, CalendarDays, ChartNoAxesColumn, ClipboardCheck, CreditCard, GraduationCap,
  LayoutDashboard, LogOut, Menu, MessageSquare, Settings, Shield, UserRound, Users, Wifi, WifiOff,
  X,
} from 'lucide-react';
import type { OwnerSession } from '@yenkasa/contracts';
import { CloudDatabaseSetupPage } from '../../renderer/CloudDatabaseSetupPage';
import { OwnerLoginPage } from '../../renderer/OwnerLoginPage';
import { SchoolSetupPage } from './SchoolSetupPage';
import { ownerApi, schoolSetupApi } from '../../renderer/api';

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
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => { setOwner(ownerSession); }, [ownerSession]);
  useEffect(() => {
    const update = () => setNetworkOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    const loadAccess = async () => {
      try {
        const [, account] = await Promise.all([schoolSetupApi.get(), ownerApi.status()]);
        setOwnerRequired(account.passwordSet);
        if (account.passwordSet && !ownerSession) setActive('School Login');
        else setActive('School Setup');
      } catch { /* setup remains locally reachable so first-run errors are actionable */ }
    };
    void loadAccess();
    void window.desktopBridge?.cloud.getConfig().then((config) => setCloudConfigured(Boolean(config.passwordConfigured))).catch(() => setCloudConfigured(false));
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, [ownerSession]);

  const signOut = () => { onLogout(); setOwner(null); setActive('School Login'); };
  const navigate = (label: string) => {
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
      <div className="school-app-sidebar-status"><span className={networkOnline ? 'status-dot online' : 'status-dot offline'} />{networkOnline ? 'System Online' : 'Offline mode'}<small>{cloudConfigured ? 'Cloud sync configured' : 'Local sync queue ready'}</small></div>
    </aside>
    <main className="school-app-main">
      <header className="school-app-topbar"><button type="button" className="school-app-menu" aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setSidebarOpen((value) => !value)}>{sidebarOpen ? <X /> : <Menu />}</button><div><strong>{active === 'School Login' ? 'School Management' : active}</strong><small>YenkasaBusinessSuite · School workspace</small></div><div className="school-app-top-actions"><span>{networkOnline ? <Wifi size={16} /> : <WifiOff size={16} />}{networkOnline ? 'Online' : 'Offline'}</span>{owner && <button type="button" onClick={signOut}><LogOut size={16} /> Sign out</button>}</div></header>
      <section className="school-app-content">
        {active === 'School Setup' && (!ownerRequired || owner) ? <SchoolSetupPage onCancel={() => setActive('Dashboard')} />
          : active === 'School Login' || (!owner && active !== 'School Setup') ? <div className="school-login-wrap"><OwnerLoginPage variant="school" onAuthenticated={(session) => { setOwner(session); onAuthenticated(session); setActive('School Setup'); }} /></div>
          : active === 'Settings' ? <CloudDatabaseSetupPage onSaved={() => { setCloudConfigured(true); setActive('Settings'); }} />
          : <section className="school-module-coming"><div><GraduationCap size={30} /></div><h1>{active}</h1><p>This school workspace is reserved for the next validated School Management phase.</p><span>Coming Soon</span>{active !== 'School Setup' && <button type="button" onClick={() => setActive('School Setup')}>Open School Setup</button>}</section>}
      </section>
    </main>
    <button type="button" className={`school-sidebar-backdrop ${sidebarOpen ? 'visible' : ''}`} aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />
  </div>;
}

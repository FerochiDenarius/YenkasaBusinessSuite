import { useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronRight, Cloud, Database, GraduationCap, LogIn, Settings2, ShieldCheck, Users, Wifi, WifiOff } from 'lucide-react';
import { CloudDatabaseSetupPage } from './CloudDatabaseSetupPage';
import { ProductLogo } from './ProductLogo';
import type { IndustryProfile, InstallationStatus } from './api';

const labels: Record<IndustryProfile, { name: string; organization: string; login: string; staff: string }> = {
  BEVERAGE_WATER_MANUFACTURING: { name: 'Drinks Manufacturing', organization: 'factory', login: 'Resume Setup / Login', staff: 'Staff Login' },
  BUILDERS_STOCK_MANAGEMENT: { name: 'Builders Stock Management', organization: 'business', login: 'Owner Login', staff: 'Branch / Staff Login' },
  SCHOOL_MANAGEMENT: { name: 'School Management', organization: 'school', login: 'School Login', staff: 'Staff Login' },
  BLOCK_FACTORY_MANUFACTURING: { name: 'Block Factory Manufacturing', organization: 'factory', login: 'Owner Login', staff: 'Branch / Staff Login' },
};

export function IndustryDatabaseConfigurationPage({
  industry,
  cloudConfigured,
  organizationConfigured = false,
  installationStatus = null,
  onContinue,
  onCloudSaved = () => undefined,
  onBack = () => undefined,
}: {
  industry: IndustryProfile;
  cloudConfigured: boolean;
  organizationConfigured?: boolean;
  installationStatus?: InstallationStatus | null;
  onContinue: () => void;
  onCloudSaved?: () => void;
  onBack?: () => void;
}) {
  const [configureCloud, setConfigureCloud] = useState(false);
  const info = labels[industry];
  const online = navigator.onLine;
  const organizationExists = organizationConfigured || Boolean(installationStatus?.companyFound);
  const connected = Boolean(installationStatus?.cloudConnected);

  if (configureCloud) return <main className="industry-database-stage">
    <button className="industry-stage-back" type="button" onClick={() => setConfigureCloud(false)}><ArrowLeft size={18} /> Back to {info.name} Welcome</button>
    <CloudDatabaseSetupPage onSaved={() => { setConfigureCloud(false); onCloudSaved(); }} onWorkspaceSelected={async () => { setConfigureCloud(false); onCloudSaved(); onContinue(); }} />
  </main>;

  return <main className="industry-database-stage">
    <header className="industry-stage-header"><ProductLogo className="industry-stage-product-logo" /><div><strong>YenkasaBusinessSuite</strong><small>{info.name}</small></div></header>
    <section className="industry-db-card industry-welcome-card">
      <div className="industry-db-heading"><span><GraduationCap size={28} /></span><div><h1>Welcome to {info.name}</h1><p>Your {info.organization} workspace is stored separately and remains available offline.</p></div></div>
      <div className="industry-db-local"><CheckCircle2 size={23} /><div><strong>Local SQLite workspace</strong><small>Workspace and local records are kept on this device.</small></div><span>Ready</span></div>
      <div className="industry-db-cloud">
        <div><Cloud size={22} /><section><strong>Cloud PostgreSQL</strong><small>{connected ? 'Connection verified and available.' : cloudConfigured ? 'Configuration saved; cloud is currently unreachable or has not been checked.' : 'Configure your own Supabase PostgreSQL database to continue initial setup.'}</small></section></div>
        <span className={connected ? 'cloud-state-online' : 'cloud-state-offline'}>{online && connected ? <Wifi size={15} /> : <WifiOff size={15} />}{online && connected ? 'Connected' : cloudConfigured ? 'Offline' : 'Not configured'}</span>
        <button type="button" onClick={() => setConfigureCloud(true)}><Settings2 size={15} />{cloudConfigured ? 'Change Database' : 'Configure Database'}</button>
      </div>

      {(cloudConfigured || organizationExists) && <>
        <div className="industry-welcome-readiness" role="status">
          <ShieldCheck size={19} />
          <span><strong>{organizationExists ? 'Organization found' : connected ? 'Ready for organization setup' : cloudConfigured ? 'Saved database connection' : 'Database configuration required'}</strong><small>{organizationExists ? `Open ${info.name} authentication to continue.` : connected ? `The database connection is verified for this ${info.organization}.` : cloudConfigured ? 'Your saved connection is retained. Check connectivity before setting up a new organization.' : 'Test and save a customer-owned PostgreSQL connection before setting up a new organization.'}</small></span>
        </div>
        <div className="industry-welcome-actions">
          {organizationExists && (industry !== 'BEVERAGE_WATER_MANUFACTURING' || cloudConfigured) ? <>
            <button type="button" className="industry-continue" onClick={onContinue}><LogIn size={17} />{info.login}<ChevronRight size={18} /></button>
            {industry !== 'SCHOOL_MANAGEMENT' && <button type="button" className="industry-secondary-action" onClick={onContinue}><Users size={17} />{info.staff}</button>}
          </> : cloudConfigured && (connected || industry === 'BEVERAGE_WATER_MANUFACTURING') && <button type="button" className="industry-continue" onClick={onContinue}><ShieldCheck size={17} />Set Up {industry === 'SCHOOL_MANAGEMENT' ? 'School' : industry === 'BUILDERS_STOCK_MANAGEMENT' ? 'Business' : 'Factory'}<ChevronRight size={18} /></button>}
        </div>
      </>}
      <footer className="industry-welcome-footer"><button type="button" onClick={() => setConfigureCloud(true)}><Database size={16} />Database Configuration</button><button type="button" onClick={onBack}><ArrowLeft size={16} />Back to BusinessSuite Welcome</button></footer>
    </section>
  </main>;
}

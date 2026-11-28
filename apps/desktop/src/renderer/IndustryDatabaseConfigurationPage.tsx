import { useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Cloud, Database, Wifi, WifiOff } from 'lucide-react';
import { CloudDatabaseSetupPage } from './CloudDatabaseSetupPage';
import type { IndustryProfile } from './api';

const names: Record<IndustryProfile, string> = {
  SCHOOL_MANAGEMENT: 'School Management',
  BLOCK_FACTORY_MANUFACTURING: 'Block Factory Manufacturing',
};

export function IndustryDatabaseConfigurationPage({ industry, cloudConfigured, onContinue }: { industry: IndustryProfile; cloudConfigured: boolean; onContinue: () => void }) {
  const [configureCloud, setConfigureCloud] = useState(false);
  const [cloudReady, setCloudReady] = useState(cloudConfigured);
  const [online] = useState(navigator.onLine);
  if (configureCloud) return <main className="industry-database-stage"><button className="industry-stage-back" type="button" onClick={() => setConfigureCloud(false)}><ChevronLeft size={18} /> Back</button><CloudDatabaseSetupPage onSaved={() => { setCloudReady(true); setConfigureCloud(false); }} /></main>;
  return <main className="industry-database-stage">
    <header className="industry-stage-header"><div className="industry-cube-logo"><Database size={28} /></div><div><strong>YenkasaBusinessSuite</strong><small>{names[industry]} · Initial setup</small></div></header>
    <div className="industry-setup-steps compact"><div className="complete"><b><CheckCircle2 size={18} /></b><strong>Select Business</strong></div><i><ChevronRight /></i><div className="current"><b>2</b><strong>Database Configuration</strong></div><i><ChevronRight /></i><div><b>3</b><strong>Business Setup</strong></div></div>
    <section className="industry-db-card"><div className="industry-db-heading"><span><Database size={27} /></span><div><h1>Database Configuration</h1><p>Your local database is ready. It keeps the application available offline.</p></div></div>
      <div className="industry-db-local"><CheckCircle2 size={23} /><div><strong>Local SQLite database</strong><small>Ready · Available on this device</small></div><span>Configured</span></div>
      <div className="industry-db-cloud"><div><Cloud size={22} /><section><strong>Cloud database and synchronization</strong><small>{cloudReady ? 'Cloud connection credentials are saved on this device.' : 'Optional. Connect PostgreSQL through Supabase to enable cloud synchronization.'}</small></section></div><span className={online ? 'cloud-state-online' : 'cloud-state-offline'}>{online ? <Wifi size={15} /> : <WifiOff size={15} />}{online ? 'Network available' : 'Offline'}</span><button type="button" onClick={() => setConfigureCloud(true)}>{cloudReady ? 'Review connection' : 'Configure cloud database'}</button></div>
      <div className="industry-db-actions"><button type="button" className="industry-continue" onClick={onContinue}>Continue to {industry === 'SCHOOL_MANAGEMENT' ? 'School Setup' : 'Business Setup'} <ChevronRight size={20} /></button></div>
      <p className="industry-db-privacy">Industry selection is saved locally. Cloud configuration is protected by the operating-system credential store.</p>
    </section>
  </main>;
}

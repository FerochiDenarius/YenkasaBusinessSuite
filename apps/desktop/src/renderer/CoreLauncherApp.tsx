import { lazy, Suspense, useEffect, useState } from 'react';
import type { OwnerSession } from '@yenkasa/contracts';
import { IndustryDatabaseConfigurationPage } from './IndustryDatabaseConfigurationPage';
import { IndustryLauncherPage } from './IndustryLauncherPage';
import { industryApi, installationApi, type IndustryProfile } from './api';

const SchoolManagementApp = lazy(() => import('../industries/school-management').then((module) => ({ default: module.SchoolManagementApp })));
const BlockFactoryApplication = lazy(() => import('../industries/block-factory').then((module) => ({ default: module.BlockFactoryApplication })));

export function CoreLauncherApp() {
  const [selectedIndustry, setSelectedIndustry] = useState<IndustryProfile | ''>('');
  const [databaseStage, setDatabaseStage] = useState(false);
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [error, setError] = useState('');
  const [industryLaunched, setIndustryLaunched] = useState(false);
  const [ownerSession, setOwnerSession] = useState<OwnerSession | null>(() => {
    try { return JSON.parse(sessionStorage.getItem('yenkasa-owner-session-data') ?? 'null') as OwnerSession | null; }
    catch { return null; }
  });

  useEffect(() => {
    const syncNetwork = () => setOnline(navigator.onLine);
    window.addEventListener('online', syncNetwork);
    window.addEventListener('offline', syncNetwork);
    void window.desktopBridge?.cloud.getConfig().then((config) => setCloudConfigured(Boolean(config.passwordConfigured))).catch(() => setCloudConfigured(false));
    void Promise.all([industryApi.selection(), installationApi.status(), window.desktopBridge?.industry.installed()]).then(async ([selection, status, installed]) => {
      if (!selection.industryProfile) return;
      setSelectedIndustry(selection.industryProfile);
      if (import.meta.env.DEV) {
        if (selection.organizationConfigured) setIndustryLaunched(true);
        else setDatabaseStage(true);
        return;
      }
      if (installed?.some((item) => item.industryId === selection.industryProfile)) {
        if (status.companyFound) await window.desktopBridge?.industry.launchInstalled(selection.industryProfile);
        else setDatabaseStage(true);
      }
    }).catch(() => undefined);
    return () => { window.removeEventListener('online', syncNetwork); window.removeEventListener('offline', syncNetwork); };
  }, []);

  const selectIndustry = async (industry: IndustryProfile) => {
    setError('');
    try {
      const selected = await industryApi.select(industry);
      setSelectedIndustry(selected.industryProfile);
      setDatabaseStage(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to select this industry.'); }
  };

  const finishDatabaseSetup = async () => {
    if (!selectedIndustry) return;
    if (import.meta.env.DEV) {
      setIndustryLaunched(true);
      return;
    }
    try {
      const installed = await window.desktopBridge?.industry.installed();
      if (!installed?.some((item) => item.industryId === selectedIndustry)) throw new Error('Install the selected industry package before continuing.');
      await window.desktopBridge?.industry.launchInstalled(selectedIndustry);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to launch the installed industry.'); }
  };

  if (industryLaunched && selectedIndustry === 'SCHOOL_MANAGEMENT') return <Suspense fallback={<div className="industry-loading">Opening School Management…</div>}><SchoolManagementApp ownerSession={ownerSession} onAuthenticated={(session) => { setOwnerSession(session); sessionStorage.setItem('yenkasa-owner-session-data', JSON.stringify(session)); }} onLogout={() => { sessionStorage.removeItem('yenkasa-owner-session'); sessionStorage.removeItem('yenkasa-owner-session-data'); setOwnerSession(null); }} /></Suspense>;
  if (industryLaunched && selectedIndustry === 'BLOCK_FACTORY_MANUFACTURING') return <Suspense fallback={<div className="industry-loading">Opening Block Factory Manufacturing…</div>}><BlockFactoryApplication /></Suspense>;

  return <>
    {databaseStage && selectedIndustry
      ? <IndustryDatabaseConfigurationPage industry={selectedIndustry} cloudConfigured={cloudConfigured} onContinue={() => void finishDatabaseSetup()} />
      : <IndustryLauncherPage selectedIndustry={selectedIndustry} online={online} onContinue={(industry) => void selectIndustry(industry)} onHelp={() => window.alert('Select an industry package, install it, then configure this computer.')} />}
    {error && <div className="suite-launcher-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')}>Dismiss</button></div>}
  </>;
}

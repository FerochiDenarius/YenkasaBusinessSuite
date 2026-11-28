import { useEffect, useState } from 'react';
import { IndustryDatabaseConfigurationPage } from './IndustryDatabaseConfigurationPage';
import { IndustryLauncherPage } from './IndustryLauncherPage';
import { industryApi, installationApi, type IndustryProfile } from './api';

export function CoreLauncherApp() {
  const [selectedIndustry, setSelectedIndustry] = useState<IndustryProfile | ''>('');
  const [databaseStage, setDatabaseStage] = useState(false);
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [error, setError] = useState('');

  useEffect(() => {
    const syncNetwork = () => setOnline(navigator.onLine);
    window.addEventListener('online', syncNetwork);
    window.addEventListener('offline', syncNetwork);
    void window.desktopBridge?.cloud.getConfig().then((config) => setCloudConfigured(Boolean(config.passwordConfigured))).catch(() => setCloudConfigured(false));
    void Promise.all([industryApi.selection(), installationApi.status(), window.desktopBridge?.industry.installed()]).then(async ([selection, status, installed]) => {
      if (!selection.industryProfile) return;
      setSelectedIndustry(selection.industryProfile);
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
    try {
      const installed = await window.desktopBridge?.industry.installed();
      if (!installed?.some((item) => item.industryId === selectedIndustry)) throw new Error('Install the selected industry package before continuing.');
      await window.desktopBridge?.industry.launchInstalled(selectedIndustry);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to launch the installed industry.'); }
  };

  return <>
    {databaseStage && selectedIndustry
      ? <IndustryDatabaseConfigurationPage industry={selectedIndustry} cloudConfigured={cloudConfigured} onContinue={() => void finishDatabaseSetup()} />
      : <IndustryLauncherPage selectedIndustry={selectedIndustry} online={online} onContinue={(industry) => void selectIndustry(industry)} onHelp={() => window.alert('Select an industry package, install it, then configure this computer.')} />}
    {error && <div className="suite-launcher-error" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')}>Dismiss</button></div>}
  </>;
}

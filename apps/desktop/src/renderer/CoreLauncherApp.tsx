import './suite-dark-welcome.css';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AvailableDatabasesPage } from './AvailableDatabasesPage';
import { IndustryDatabaseConfigurationPage } from './IndustryDatabaseConfigurationPage';
import { IndustryLauncherPage } from './IndustryLauncherPage';
import {
  industryApi,
  installationApi,
  type IndustryProfile,
  type InstallationStatus,
} from './api';

const SchoolManagementApp = lazy(() =>
  import('../industries/school-management').then((module) => ({
    default: module.SchoolManagementApp,
  })),
);
const BlockFactoryApplication = lazy(() =>
  import('../industries/block-factory').then((module) => ({
    default: module.BlockFactoryApplication,
  })),
);

const BuildersStockApp = lazy(() => import('../industries/builders-stock').then(module => ({ default: module.BuildersStockApp })));

export function CoreLauncherApp() {
  useEffect(() => {
    try { document.documentElement.dataset.theme = localStorage.getItem('yenkasa.school.personal-theme') === 'dark' ? 'dark' : 'light'; } catch { /* Keep current appearance. */ }
  }, []);
  const [selectedIndustry, setSelectedIndustry] = useState<
    IndustryProfile | ''
  >('');
  const [databasePicker, setDatabasePicker] = useState(false);
  const [databaseStage, setDatabaseStage] = useState(false);
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [organizationConfigured, setOrganizationConfigured] = useState(false);
  const [installationStatus, setInstallationStatus] =
    useState<InstallationStatus | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [error, setError] = useState('');
  const [industryLaunched, setIndustryLaunched] = useState(false);
  const selectionInProgress = useRef(false);
  const initialProbeGeneration = useRef(0);
  const [initializing, setInitializing] = useState(() => new URLSearchParams(window.location.search).has('configureIndustry'));
  useEffect(() => {
    const syncNetwork = () => setOnline(navigator.onLine);
    window.addEventListener('online', syncNetwork);
    window.addEventListener('offline', syncNetwork);
    const requestedIndustry = new URLSearchParams(window.location.search).get(
      'configureIndustry',
    ) as IndustryProfile | null;
    const generation = ++initialProbeGeneration.current;
    void Promise.all([
      window.desktopBridge?.cloud.getConfig(),
      industryApi.selection(),
      installationApi.status(),
    ])
      .then(([config, selection, status]) => {
        if (generation !== initialProbeGeneration.current) return;
        setCloudConfigured(Boolean(config?.passwordConfigured));
        setInstallationStatus(status);
        setOrganizationConfigured(selection.organizationConfigured);
        if (
          !requestedIndustry ||
          (selection.industryProfile !== requestedIndustry && !(requestedIndustry === 'BEVERAGE_WATER_MANUFACTURING' && !selection.industryProfile))
        )
          return;
        setSelectedIndustry(requestedIndustry);
        setDatabaseStage(true);
      })
      .catch((reason: unknown) => {
      if (generation === initialProbeGeneration.current && requestedIndustry) setError(reason instanceof Error ? reason.message : String(reason));
    }).finally(() => {
      if (generation === initialProbeGeneration.current) setInitializing(false);
    });
    return () => {
      ++initialProbeGeneration.current;
      window.removeEventListener('online', syncNetwork);
      window.removeEventListener('offline', syncNetwork);
    };
  }, []);

  // Existing registered industries open directly into Database Configuration.
  // Keep the picker for first-time setup and multiple registered organizations.
  const selectIndustry = async (industry: IndustryProfile) => {
    if (selectionInProgress.current) return;
    selectionInProgress.current = true;
    ++initialProbeGeneration.current;
    setError('');
    try {
      const bridge = window.desktopBridge;
      if (!bridge?.workspace) throw new Error('Workspace service is unavailable.');
      const records = (await bridge.workspace.list()).filter(item => item.industryId === industry);
      if (records.length !== 1) {
        setSelectedIndustry(industry);
        setDatabasePicker(true);
        return;
      }
      const switching = await bridge.workspace.open(industry, records[0].id);
      if (switching) return;
      const active = await bridge.workspace.current();
      if (!active || active.industryId !== industry) throw new Error('The selected industry workspace is not active.');
      const [config, selection, status] = await Promise.all([
        bridge.cloud.getConfig(), industryApi.selection(), installationApi.status(),
      ]);
      setSelectedIndustry(industry);
      setCloudConfigured(Boolean(config.passwordConfigured));
      setOrganizationConfigured(selection.organizationConfigured);
      setInstallationStatus(status);
      setDatabasePicker(false);
      setDatabaseStage(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to open this industry.');
    } finally {
      selectionInProgress.current = false;
    }
  };

  const finishDatabaseSetup = async (beverageLogin?: 'staff') => {
    if (!selectedIndustry) return;
    if (import.meta.env.DEV && selectedIndustry !== 'BEVERAGE_WATER_MANUFACTURING') {
      setIndustryLaunched(true);
      return;
    }
    try {
      await window.desktopBridge?.industry.launchInstalled(selectedIndustry, beverageLogin);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to launch the installed industry.',
      );
    }
  };

  const returnToBusinessSuiteWelcome = () => {
    setIndustryLaunched(false);
    setDatabaseStage(false);
    setDatabasePicker(false);
    setSelectedIndustry('');
    setError('');
  };

  if (initializing) return <div className="industry-loading" role="status">Preparing your workspace…</div>;

  if (industryLaunched && selectedIndustry === 'BUILDERS_STOCK_MANAGEMENT')
    return <Suspense fallback={<div className="industry-loading">Opening Builders Stock…</div>}><BuildersStockApp /></Suspense>;
  if (industryLaunched && selectedIndustry === 'SCHOOL_MANAGEMENT')
    return (
      <Suspense
        fallback={
          <div className="industry-loading">Opening School Management…</div>
        }
      >
        <SchoolManagementApp />
      </Suspense>
    );
  if (industryLaunched && selectedIndustry === 'BLOCK_FACTORY_MANUFACTURING')
    return (
      <Suspense
        fallback={
          <div className="industry-loading">
            Opening Block Factory Manufacturing…
          </div>
        }
      >
        <BlockFactoryApplication />
      </Suspense>
    );

  return (
    <>
      {databasePicker && selectedIndustry ? (
        <main className="industry-database-stage">
          <AvailableDatabasesPage industryFilter={selectedIndustry} onBack={returnToBusinessSuiteWelcome} onSelected={async () => { setDatabasePicker(false); const [config, selection, status] = await Promise.all([window.desktopBridge!.cloud.getConfig(), industryApi.selection(), installationApi.status()]); setCloudConfigured(Boolean(config.passwordConfigured)); setOrganizationConfigured(selection.organizationConfigured); setInstallationStatus(status); setDatabaseStage(true); }} />
        </main>
      ) : databaseStage && selectedIndustry ? (
        <IndustryDatabaseConfigurationPage
          industry={selectedIndustry}
          cloudConfigured={cloudConfigured}
          organizationConfigured={organizationConfigured}
          installationStatus={installationStatus}
          onContinue={() => void finishDatabaseSetup()}
          onStaffLogin={selectedIndustry === 'BEVERAGE_WATER_MANUFACTURING'
            ? () => void finishDatabaseSetup('staff')
            : undefined}
          onCloudSaved={() => {
            setCloudConfigured(true);
            setInstallationStatus(null);
            void Promise.all([industryApi.selection(), installationApi.status()])
              .then(([selection, status]) => {
                setOrganizationConfigured(selection.organizationConfigured);
                setInstallationStatus(status);
              })
              .catch((reason: unknown) => {
                setError(reason instanceof Error ? reason.message : String(reason));
              });
          }}
          onBack={returnToBusinessSuiteWelcome}
        />
      ) : (
        <IndustryLauncherPage
          selectedIndustry={selectedIndustry}
          online={online}
          onContinue={selectIndustry}
          onHelp={() =>
            window.alert(
              'Select an industry package, install it, then configure this computer.',
            )
          }
        />
      )}
      {error && (
        <div className="suite-launcher-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}

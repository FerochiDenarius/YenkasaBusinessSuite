import './suite-dark-welcome.css';
import { lazy, Suspense, useEffect, useState } from 'react';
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
  const [databaseStage, setDatabaseStage] = useState(false);
  const [cloudConfigured, setCloudConfigured] = useState(false);
  const [organizationConfigured, setOrganizationConfigured] = useState(false);
  const [installationStatus, setInstallationStatus] =
    useState<InstallationStatus | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [error, setError] = useState('');
  const [industryLaunched, setIndustryLaunched] = useState(false);
  useEffect(() => {
    const syncNetwork = () => setOnline(navigator.onLine);
    window.addEventListener('online', syncNetwork);
    window.addEventListener('offline', syncNetwork);
    const requestedIndustry = new URLSearchParams(window.location.search).get(
      'configureIndustry',
    ) as IndustryProfile | null;
    void Promise.all([
      window.desktopBridge?.cloud.getConfig(),
      industryApi.selection(),
      installationApi.status(),
    ])
      .then(([config, selection, status]) => {
        setCloudConfigured(Boolean(config?.passwordConfigured));
        setInstallationStatus(status);
        setOrganizationConfigured(selection.organizationConfigured);
        if (
          !requestedIndustry ||
          selection.industryProfile !== requestedIndustry
        )
          return;
        setSelectedIndustry(requestedIndustry);
        setDatabaseStage(true);
      })
      .catch((reason: unknown) => {
      if (requestedIndustry) setError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => {
      window.removeEventListener('online', syncNetwork);
      window.removeEventListener('offline', syncNetwork);
    };
  }, []);

  const selectIndustry = async (industry: IndustryProfile) => {
    setError('');

    try {
      const bridge = window.desktopBridge;

      if (!bridge?.workspace) {
        throw new Error('Workspace service is unavailable.');
      }

      const switching = await bridge.workspace.open(industry);

      if (switching) return;

      const workspace = await bridge.workspace.current();

      if (!workspace || workspace.industryId !== industry) {
        throw new Error('The selected industry workspace is not active.');
      }

      const selected = await industryApi.select(industry);

      setSelectedIndustry(selected.industryProfile);
      setOrganizationConfigured(selected.organizationConfigured);
      const [config, status] = await Promise.all([bridge.cloud.getConfig(), installationApi.status()]);
      setCloudConfigured(Boolean(config.passwordConfigured));
      setInstallationStatus(status);
      setDatabaseStage(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to select this industry.',
      );
    }
  };

  const finishDatabaseSetup = async () => {
    if (!selectedIndustry) return;
    if (import.meta.env.DEV) {
      setIndustryLaunched(true);
      return;
    }
    try {
      await window.desktopBridge?.industry.launchInstalled(selectedIndustry);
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
    setSelectedIndustry('');
    setError('');
  };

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
      {databaseStage && selectedIndustry ? (
        <IndustryDatabaseConfigurationPage
          industry={selectedIndustry}
          cloudConfigured={cloudConfigured}
          organizationConfigured={organizationConfigured}
          installationStatus={installationStatus}
          onContinue={() => void finishDatabaseSetup()}
          onCloudSaved={() => {
            // Saving re-tests the credentials and waits for the workspace API to restart.
            // Preserve that verified result instead of restoring the stale pre-save probe.
            setCloudConfigured(true);
            setInstallationStatus((current) => ({
              state: current?.companyFound
                ? 'COMPANY_REGISTERED'
                : 'COMPANY_NOT_REGISTERED',
              databaseConfigured: true,
              cloudConnected: true,
              companyFound: current?.companyFound ?? false,
              schemaReady: current?.schemaReady,
              companyId: current?.companyId,
              registeredName: current?.registeredName,
              tradingName: current?.tradingName,
            }));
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

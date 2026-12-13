import { ipcRenderer, contextBridge } from "electron";
const releaseInfo = ipcRenderer.sendSync("desktop:release-info");
contextBridge.exposeInMainWorld("desktopBridge", {
  beverage: {
    catalog: (operation, branchId, payload, session) => ipcRenderer.invoke("beverage:catalog", operation, branchId, payload, session),
    subscription: (operation, payload, session) => ipcRenderer.invoke("beverage:subscription", operation, payload, session),
    setup: (operation, payload, ownerSession = "") => ipcRenderer.invoke("beverage:setup", operation, payload, ownerSession),
    auth: (operation, payload) => ipcRenderer.invoke("beverage:auth", operation, payload)
  },
  updates: {
    state: () => ipcRenderer.invoke("updates:state"),
    retry: () => ipcRenderer.invoke("updates:retry"),
    install: () => ipcRenderer.invoke("updates:install"),
    subscribe: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on("updates:state", listener);
      return () => ipcRenderer.removeListener("updates:state", listener);
    }
  },
  platform: process.platform,
  architecture: process.arch,
  version: releaseInfo.version,
  bundledSchool: releaseInfo.bundledSchool,
  beverageDevelopmentSource: releaseInfo.beverageDevelopmentSource,
  apiBaseUrl: releaseInfo.apiBaseUrl,
  print: () => ipcRenderer.invoke("desktop:print"),
  exportPdf: (requestedPath, pageSize) => ipcRenderer.invoke("desktop:export-pdf", requestedPath, pageSize),
  exportSpreadsheet: (content, suggestedName) => ipcRenderer.invoke("desktop:export-spreadsheet", content, suggestedName),
  school: {
    pickLogo: () => ipcRenderer.invoke("school:pick-logo")
  },
  cloud: {
    getConfig: (id) => ipcRenderer.invoke("cloud:get-config", id),
    testConfig: (payload, id, industryId) => ipcRenderer.invoke("cloud:test-config", payload, id, industryId),
    saveConfig: (payload, id) => ipcRenderer.invoke("cloud:save-config", payload, id),
    prepareDatabase: (payload) => ipcRenderer.invoke("cloud:prepare-database", payload)
  },
  workspace: {
    current: () => ipcRenderer.invoke("workspace:current"),
    list: () => ipcRenderer.invoke("workspace:list"),
    open: (industryId, workspaceId) => ipcRenderer.invoke("workspace:open", industryId, workspaceId),
    discoverDatabases: () => ipcRenderer.invoke("database:discover"),
    useDiscovered: (workspaceId) => ipcRenderer.invoke("database:use", workspaceId),
    createDatabase: (payload) => ipcRenderer.invoke("database:create-workspace", payload),
    renameLocalDatabase: (payload) => ipcRenderer.invoke("database:rename-local", payload)
  },
  industry: {
    available: () => ipcRenderer.invoke("industry:available"),
    installed: () => ipcRenderer.invoke("industry:installed"),
    installationDetails: (industryId) => ipcRenderer.invoke("industry:installation-details", industryId),
    download: (industryId) => ipcRenderer.invoke("industry:download", industryId),
    pauseDownload: () => ipcRenderer.invoke("industry:pause-download"),
    resumeDownload: () => ipcRenderer.invoke("industry:resume-download"),
    retryDownload: () => ipcRenderer.invoke("industry:retry-download"),
    cancelDownload: () => ipcRenderer.invoke("industry:cancel-download"),
    install: (industryId) => ipcRenderer.invoke("industry:install", industryId),
    launchInstalled: (industryId, beverageLogin) => ipcRenderer.invoke("industry:launch-installed", industryId, beverageLogin),
    rollback: (industryId) => ipcRenderer.invoke("industry:rollback", industryId),
    onDownloadProgress: (callback) => {
      const listener = (_event, snapshot) => callback(snapshot);
      ipcRenderer.on("industry:download-progress", listener);
      return () => ipcRenderer.removeListener("industry:download-progress", listener);
    },
    onInstallProgress: (callback) => {
      const listener = (_event, progress) => callback(progress);
      ipcRenderer.on("industry:install-progress", listener);
      return () => ipcRenderer.removeListener("industry:install-progress", listener);
    }
  }
});

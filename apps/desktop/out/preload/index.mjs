import { ipcRenderer, contextBridge } from "electron";
const releaseInfo = ipcRenderer.sendSync("desktop:release-info");
contextBridge.exposeInMainWorld("desktopBridge", {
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
  apiBaseUrl: releaseInfo.apiBaseUrl,
  print: () => ipcRenderer.invoke("desktop:print"),
  exportPdf: (requestedPath, pageSize) => ipcRenderer.invoke("desktop:export-pdf", requestedPath, pageSize),
  school: {
    pickLogo: () => ipcRenderer.invoke("school:pick-logo")
  },
  cloud: {
    getConfig: () => ipcRenderer.invoke("cloud:get-config"),
    testConfig: (payload) => ipcRenderer.invoke("cloud:test-config", payload),
    saveConfig: (payload) => ipcRenderer.invoke("cloud:save-config", payload)
  },
  workspace: {
    current: () => ipcRenderer.invoke("workspace:current"),
    list: () => ipcRenderer.invoke("workspace:list"),
    open: (industryId) => ipcRenderer.invoke("workspace:open", industryId)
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
    launchInstalled: (industryId) => ipcRenderer.invoke("industry:launch-installed", industryId),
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

import { EventEmitter } from 'node:events';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, Function>(),
  record: vi.fn(),
  enqueue: vi.fn(),
  check: vi.fn(),
  verify: vi.fn(),
  match: vi.fn(),
  frame: {},
  send: vi.fn(),
  updater: { current: null as any },
}));
vi.mock('electron', () => ({
  app: { getVersion: () => '0.1.10', isPackaged: true, getPath: () => 'unused' },
  ipcMain: { handle: (name: string, fn: Function) => mocks.handlers.set(name, fn) },
  BrowserWindow: class {
    webContents = { mainFrame: mocks.frame, send: mocks.send };
    focus() {}
    removeMenu() {}
    on() {}
  },
}));
vi.mock('electron-updater', () => ({ default: { get autoUpdater() { return mocks.updater.current; } } }));
vi.mock('./update-client', () => ({
  checkUpdate: mocks.check, assertFeedMatches: mocks.match, verifyDownloadedInstaller: mocks.verify,
}));
vi.mock('./update-report-queue', () => ({ createUpdateReportQueue: () => ({ enqueue: mocks.enqueue }) }));
vi.mock('./update-diagnostics', () => ({
  createUpdateDiagnostics: () => ({ record: mocks.record, begin: vi.fn() }),
}));

describe('desktop updater installer handoff', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.handlers.clear();
    vi.stubGlobal('process', Object.create(process, { platform: { value: 'win32' }, arch: { value: 'x64' } }));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  async function setup(mode: 'refused' | 'success' | 'throws' | 'busy' | 'shutdown-failed' | 'recovery-failed') {
    const release = { version: '0.1.11', notes: '', size: 100 };
    mocks.check.mockResolvedValue(release);
    mocks.verify.mockResolvedValue(undefined);
    const updater = Object.assign(new EventEmitter(), {
      checkForUpdates: vi.fn().mockResolvedValue({ isUpdateAvailable: true, updateInfo: release }),
      downloadUpdate: vi.fn().mockResolvedValue(['installer.exe']),
      quitAndInstall: vi.fn(() => {
        if (mode === 'refused' || mode === 'recovery-failed') updater.emit('error', new Error('handoff refused'));
        if (mode === 'throws') throw new Error('handoff threw');
      }),
    });
    mocks.updater.current = updater;
    const { registerUpdater } = await import('./desktop-updater');
    let sender: any;
    let owned = false;
    const recover = vi.fn(async () => {
      owned = false;
      if (mode === 'recovery-failed') throw new Error('restart failed');
    });
    const beforeInstall = vi.fn(async () => {
      if (mode === 'busy') throw new Error('backend busy');
      owned = true;
      if (mode === 'shutdown-failed') throw new Error('shutdown failed');
    });
    const registered = registerUpdater({
      loadScreen: async window => { sender = window.webContents; },
      beforeInstall, recover, ownsBackend: () => owned, parent: () => undefined,
    });
    await registered.check();
    const event = { sender, senderFrame: mocks.frame };
    await mocks.handlers.get('updates:install')!(event);
    return { updater, recover, beforeInstall, event };
  }

  it.each(['refused', 'throws'] as const)('recovers exactly once when handoff is %s', async mode => {
    const { updater, recover, beforeInstall, event } = await setup(mode);
    expect(beforeInstall).toHaveBeenCalledTimes(1);
    expect(recover).toHaveBeenCalledTimes(1);
    expect(updater.listenerCount('error')).toBe(1);
    expect(mocks.record.mock.calls.some(c => c[0] === 'handoff_requested')).toBe(false);
    expect(mocks.record.mock.calls.some(c => c[0] === 'installation_failed')).toBe(true);
    expect(mocks.handlers.get('updates:state')!(event).phase).toBe('error');
    await mocks.handlers.get('updates:retry')!(event);
    expect(mocks.handlers.get('updates:state')!(event).phase).toBe('available');
  });

  it('does not recover a backend owned by another operation', async () => {
    const { updater, recover, event } = await setup('busy');
    expect(recover).not.toHaveBeenCalled();
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    expect(mocks.handlers.get('updates:state')!(event).phase).toBe('error');
    await mocks.handlers.get('updates:retry')!(event);
    expect(mocks.handlers.get('updates:state')!(event).phase).toBe('available');
  });

  it('recovers after shutdown fails once ownership is acquired', async () => {
    const { updater, recover } = await setup('shutdown-failed');
    expect(recover).toHaveBeenCalledTimes(1);
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
  });

  it('reports failed backend recovery accurately', async () => {
    const { recover, event } = await setup('recovery-failed');
    expect(recover).toHaveBeenCalledTimes(1);
    expect(mocks.handlers.get('updates:state')!(event).message).toContain('local service could not restart');
    expect(mocks.record.mock.calls.some(c => c[0] === 'backend_recovery_failed')).toBe(true);
    expect(mocks.enqueue).toHaveBeenCalledWith(expect.objectContaining({
      event: 'backend_recovery_failed', error_code: 'BACKEND_FAILURE', stage: 'backend_recovery',
    }));
  });

  it('preserves successful handoff without recovery', async () => {
    const { updater, recover, event } = await setup('success');
    expect(updater.quitAndInstall).toHaveBeenCalledWith(false, true);
    expect(recover).not.toHaveBeenCalled();
    expect(updater.listenerCount('error')).toBe(1);
    expect(mocks.record.mock.calls.some(c => c[0] === 'handoff_requested')).toBe(true);
    expect(mocks.handlers.get('updates:state')!(event).phase).toBe('installing');
    const events = mocks.enqueue.mock.calls.map(([row]) => row);
    const available = events.find(row => row.event === 'update_available');
    expect(available).toBeDefined();
    expect(events).toContainEqual(expect.objectContaining({
      event: 'handoff_requested', attempt_id: available.attempt_id,
      current_version: '0.1.10', target_version: '0.1.11',
    }));
    expect(events).not.toContainEqual(expect.objectContaining({ event: 'update_successful' }));
  });
});

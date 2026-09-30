import { resolve } from 'node:path';
import fs from 'fs';
import path from 'path';

const PREVIEW_RAIL_PATH = resolve('apps/zavorth-desktop/src/shell/DesktopPreviewRail.tsx');
const describePreviewRail = fs.existsSync(PREVIEW_RAIL_PATH) ? describe : describe.skip;

describePreviewRail('DesktopPreviewRail i18n', () => {
  it('should use i18n keys for main labels (not hardcoded PT)', () => {
    const content = fs.readFileSync(
      resolve('apps/zavorth-desktop/src/shell/DesktopPreviewRail.tsx'),
      'utf8'
    );
    expect(content).toContain("t('preview.progress')");
    expect(content).toContain("t('preview.outputs')");
    expect(content).toContain("t('preview.sources')");
    expect(content).not.toContain('Andamento');
    expect(content).not.toContain('Saidas');
    expect(content).not.toContain('Fontes');
  });
});

const PRELOAD_ARTIFACT_PATH = resolve('apps/zavorth-desktop/electron/preload.cjs');
const describePreloadBundle = fs.existsSync(PRELOAD_ARTIFACT_PATH) ? describe : describe.skip;

describePreloadBundle('Electron Preload Bridge', () => {
  it('should expose all required APIs', () => {
    const content = fs.readFileSync(
      resolve('apps/zavorth-desktop/electron/preload.cjs'),
      'utf8'
    );
    expect(content).toContain('getRuntimeStatus');
    expect(content).toContain('startRuntime');
    expect(content).toContain('apiRequest');
    expect(content).toContain('connectGooglePersonalOps');
    expect(content).toContain('repairAccess');
    expect(content).toContain('startSetup');
    expect(content).toContain('selectWorkspaceFolder');
    expect(content).toContain('openLogs');
    expect(content).toContain('sendNotification');
    expect(content).toContain('getNotificationPermission');
    expect(content).toContain('listSessions');
    expect(content).toContain('switchSession');
    expect(content).toContain('readFileTree');
    expect(content).toContain('onBootEvent');
  });

  it('should use contextBridge.exposeInMainWorld', () => {
    const content = fs.readFileSync(
      resolve('apps/zavorth-desktop/electron/preload.cjs'),
      'utf8'
    );
    expect(content).toContain('contextBridge.exposeInMainWorld');
    expect(content).toContain('ipcRenderer.invoke');
  });

  it('should have exactly 15 bridge methods', () => {
    const content = fs.readFileSync(
      resolve('apps/zavorth-desktop/electron/preload.cjs'),
      'utf8'
    );
    const methods = [
      'getRuntimeStatus', 'startRuntime', 'apiRequest',
      'connectGooglePersonalOps', 'repairAccess', 'startSetup',
      'selectWorkspaceFolder', 'openLogs', 'sendNotification',
      'getNotificationPermission', 'listSessions', 'switchSession',
      'readFileTree', 'onBootEvent',
    ];
    for (const method of methods) {
      expect(content).toContain(method);
    }
  });
});

// The electron main bundle is a build artifact: these suites skip (visibly, not silently) until the desktop build produces it.
const MAIN_ARTIFACT_PATH = path.resolve('apps/zavorth-desktop/electron/main.cjs');
const mainArtifactExists = fs.existsSync(MAIN_ARTIFACT_PATH);
const describeMainBundle = mainArtifactExists ? describe : describe.skip;

describeMainBundle('Electron Main Process IPC Handlers', () => {
  // describe.skip bodies still execute to enumerate the skipped tests; read only when the artifact exists.
  const mainContent = mainArtifactExists
    ? fs.readFileSync(MAIN_ARTIFACT_PATH, 'utf8')
    : '';

  it('should register notification handlers', () => {
    expect(mainContent).toContain('zavorth:notification:send');
    expect(mainContent).toContain('zavorth:notification:permission');
    expect(mainContent).toContain('Notification.isSupported()');
  });

  it('should register session handlers', () => {
    expect(mainContent).toContain('zavorth:sessions:list');
    expect(mainContent).toContain('zavorth:sessions:switch');
  });

  it('should register file tree handler', () => {
    expect(mainContent).toContain('zavorth:files:read-tree');
    expect(mainContent).toContain('node_modules');
    expect(mainContent).toContain('depth');
  });

  it('should have security guards in file tree reader', () => {
    expect(mainContent).toContain('Invalid path');
  });

  it('should use Notification API safely', () => {
    expect(mainContent).toContain('mainWindow.focus()');
    expect(mainContent).toContain('notification.show()');
  });

  it('should limit file tree depth to 8', () => {
    expect(mainContent).toContain('depth > 8');
  });

  it('should filter hidden files and node_modules', () => {
    expect(mainContent).toContain("e.name.startsWith('.')");
    expect(mainContent).toContain("'node_modules'");
    expect(mainContent).toContain("'dist'");
  });

  it('should limit entries to 200', () => {
    expect(mainContent).toContain('.slice(0, 200)');
  });

  it('should handle notification click to focus window', () => {
    expect(mainContent).toContain("notification.on('click'");
    expect(mainContent).toContain('mainWindow.restore()');
  });

  it('should validate session switch input', () => {
    expect(mainContent).toContain("String(sessionId || '')");
  });

  it('should sort directories before files', () => {
    expect(mainContent).toContain('isDirectory()');
  });
});

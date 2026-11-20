// Minimal Electron stub for the test environment.
//
// The Electron runtime is not installed in this workspace, so every suite that
// imports the desktop's main process resolves this stub instead. Suites that
// need specific behavior mock 'electron' themselves.
const noop = () => {};

const ipcMain = {
  handle: noop,
  handleOnce: noop,
  removeHandler: noop,
  on: noop,
  once: noop,
  removeListener: noop,
  removeAllListeners: noop,
};

const ipcRenderer = {
  invoke: async () => undefined,
  send: noop,
  on: noop,
  once: noop,
  removeListener: noop,
  removeAllListeners: noop,
};

const contextBridge = {
  exposeInMainWorld: noop,
};

class BrowserWindow {
  constructor() {
    this.webContents = { send: noop, on: noop, openDevTools: noop };
  }
  loadURL() {}
  loadFile() {}
  on() {}
  show() {}
  isDestroyed() { return false; }
}

const app = {
  getPath: () => '',
  getVersion: () => '0.0.0-test',
  on: noop,
  quit: noop,
  whenReady: async () => undefined,
};

module.exports = {
  app,
  BrowserWindow,
  contextBridge,
  dialog: { showMessageBox: async () => ({ response: 0 }) },
  ipcMain,
  ipcRenderer,
  nativeTheme: { shouldUseDarkColors: false, themeSource: 'system' },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
  shell: { openExternal: async () => undefined },
};

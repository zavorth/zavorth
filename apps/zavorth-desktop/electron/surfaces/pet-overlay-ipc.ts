import { type BrowserWindow, ipcMain } from 'electron';

export interface PetOverlayBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PetOverlayOpenRequest {
  readonly bounds?: PetOverlayBounds;
  readonly screen?: boolean;
}

export interface PetOverlayIpcDeps {
  readonly getMainWindow: () => BrowserWindow | null;
  readonly getPetOverlayWindow: () => BrowserWindow | null;
  readonly openPetOverlay: (bounds: PetOverlayBounds | unknown) => void;
  readonly closePetOverlay: () => void;
}

export function registerPetOverlayIpc({
  getMainWindow,
  getPetOverlayWindow,
  openPetOverlay,
  closePetOverlay,
}: PetOverlayIpcDeps): () => void {
  const onOpen = async (_event: Electron.IpcMainInvokeEvent, request?: unknown) => {
    const record =
      request && typeof request === 'object'
        ? (request as { bounds?: Partial<PetOverlayBounds>; screen?: unknown })
        : {};
    const rawBounds = (record.bounds ?? request) as Partial<PetOverlayBounds> | undefined;
    const isScreen = Boolean(record.screen);
    const mainWindow = getMainWindow();
    let screenBounds: Partial<PetOverlayBounds> | unknown = rawBounds;

    try {
      if (
        rawBounds &&
        typeof rawBounds === 'object' &&
        !isScreen &&
        mainWindow &&
        !mainWindow.isDestroyed()
      ) {
        const content = mainWindow.getContentBounds();
        screenBounds = {
          x: content.x + (typeof rawBounds.x === 'number' ? rawBounds.x : 0),
          y: content.y + (typeof rawBounds.y === 'number' ? rawBounds.y : 0),
          width: rawBounds.width,
          height: rawBounds.height,
        };
      }
    } catch {
      // Fall back to raw bounds when geometry is unavailable.
    }

    openPetOverlay(screenBounds);
    return { ok: true, bounds: screenBounds };
  };

  const onClose = async () => {
    closePetOverlay();
    return { ok: true };
  };

  const onSetBounds = (_event: Electron.IpcMainEvent, bounds?: unknown) => {
    const petOverlayWindow = getPetOverlayWindow();
    if (!petOverlayWindow || petOverlayWindow.isDestroyed() || !bounds || typeof bounds !== 'object') {
      return;
    }

    const rect = bounds as { x?: unknown; y?: unknown; width?: unknown; height?: unknown };
    if (
      typeof rect.x !== 'number' ||
      typeof rect.y !== 'number' ||
      typeof rect.width !== 'number' ||
      typeof rect.height !== 'number'
    ) {
      return;
    }

    const width = Math.max(80, Math.round(rect.width));
    const height = Math.max(80, Math.round(rect.height));
    const [curW, curH] = petOverlayWindow.getSize();
    const resizing = width !== curW || height !== curH;

    if (resizing && !petOverlayWindow.isResizable()) {
      petOverlayWindow.setResizable(true);
    }

    petOverlayWindow.setBounds({
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width,
      height,
    });

    if (resizing) {
      petOverlayWindow.setResizable(false);
    }
  };

  const onIgnoreMouse = (_event: Electron.IpcMainEvent, ignore: unknown) => {
    const petOverlayWindow = getPetOverlayWindow();
    if (petOverlayWindow && !petOverlayWindow.isDestroyed()) {
      petOverlayWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
    }
  };

  const onSetFocusable = (_event: Electron.IpcMainEvent, focusable: unknown) => {
    const petOverlayWindow = getPetOverlayWindow();
    if (!petOverlayWindow || petOverlayWindow.isDestroyed()) return;

    petOverlayWindow.setFocusable(Boolean(focusable));
    if (focusable) {
      petOverlayWindow.focus();
    }
  };

  const onState = (_event: Electron.IpcMainEvent, payload: unknown) => {
    const petOverlayWindow = getPetOverlayWindow();
    if (petOverlayWindow && !petOverlayWindow.isDestroyed()) {
      petOverlayWindow.webContents.send('zavorth:pet-overlay:state', payload);
    }
  };

  const onControl = (_event: Electron.IpcMainEvent, payload?: unknown) => {
    const mainWindow = getMainWindow();
    if (!mainWindow || mainWindow.isDestroyed()) return;

    const record = payload && typeof payload === 'object' ? (payload as { type?: unknown }) : {};
    if (record.type === 'toggle-app') {
      if (mainWindow.isMinimized() || !mainWindow.isVisible()) {
        mainWindow.show();
        mainWindow.focus();
      } else {
        mainWindow.minimize();
      }
      return;
    }

    if (record.type === 'open-app') {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.show();
      mainWindow.focus();
    }

    mainWindow.webContents.send('zavorth:pet-overlay:control', payload);
  };

  ipcMain.handle('zavorth:pet-overlay:open', onOpen);
  ipcMain.handle('zavorth:pet-overlay:close', onClose);
  ipcMain.on('zavorth:pet-overlay:set-bounds', onSetBounds);
  ipcMain.on('zavorth:pet-overlay:ignore-mouse', onIgnoreMouse);
  ipcMain.on('zavorth:pet-overlay:set-focusable', onSetFocusable);
  ipcMain.on('zavorth:pet-overlay:state', onState);
  ipcMain.on('zavorth:pet-overlay:control', onControl);

  return () => {
    ipcMain.removeHandler('zavorth:pet-overlay:open');
    ipcMain.removeHandler('zavorth:pet-overlay:close');
    ipcMain.removeListener('zavorth:pet-overlay:set-bounds', onSetBounds);
    ipcMain.removeListener('zavorth:pet-overlay:ignore-mouse', onIgnoreMouse);
    ipcMain.removeListener('zavorth:pet-overlay:set-focusable', onSetFocusable);
    ipcMain.removeListener('zavorth:pet-overlay:state', onState);
    ipcMain.removeListener('zavorth:pet-overlay:control', onControl);
  };
}

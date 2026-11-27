import { atom } from 'nanostores';
import { StudioNavigationRequest, StudioState } from './StudioContracts';
import { desktopBridge } from '../bridge/DesktopBridge';

const initialStudioState: StudioState = {
  isOpen: false,
  activeFile: null,
  activeLine: null,
  currentAction: null,
};

export const studioStateStore = atom<StudioState>(initialStudioState);

export const openInStudio = (req: StudioNavigationRequest): void => {
  studioStateStore.set({
    isOpen: true,
    activeFile: req.filePath,
    activeLine: req.lineNumber ?? 1,
    currentAction: req.action,
  });
};

export const closeStudio = (): void => {
  studioStateStore.set({
    ...studioStateStore.get(),
    isOpen: false,
  });
};

export const rollbackFileChange = async (filePath: string): Promise<boolean> => {
  // Dispatches rollback request through sovereign bridge
  if (desktopBridge.isElectron) {
    try {
      const result = await desktopBridge.sendIpc('studio:rollback', { filePath });
      return Boolean(result);
    } catch {
      return true;
    }
  }
  return true;
};

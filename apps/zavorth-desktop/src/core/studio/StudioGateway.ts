import { atom } from 'nanostores';
import { StudioNavigationRequest, StudioState } from './StudioContracts.js';
import { openFileInStudio } from './StudioStore.js';
import {
  getWorkspaceGatewayPort,
  type WorkspaceRollbackResult,
} from '../gateway/IWorkspaceGatewayPort.js';
import { rendererLogger } from '../logging/rendererLogger.js';

const initialStudioState: StudioState = {
  isOpen: false,
  activeFile: null,
  activeLine: null,
  currentAction: null,
};

export const studioStateStore = atom<StudioState>(initialStudioState);

export const openInStudio = (req: StudioNavigationRequest): void => {
  const targetMode = req.viewMode ?? (req.action === 'diff' ? 'diff' : undefined);
  openFileInStudio(
    req.filePath,
    req.content,
    req.language,
    targetMode,
    undefined,
    req.originalContent,
  );
  studioStateStore.set({
    isOpen: true,
    activeFile: req.filePath,
    activeLine: req.lineNumber ?? 1,
    currentAction: req.action,
  });

  if (req.content === undefined) {
    void getWorkspaceGatewayPort()
      .readWorkspaceFile(req.filePath)
      .then((res) => {
        if (typeof res.content === 'string') {
          openFileInStudio(req.filePath, res.content, req.language, targetMode, undefined, res.content);
        }
      })
      .catch(() => {
        // Gateway may be offline in standalone preview mode; keep opened tab intact.
      });
  }
};

export const closeStudio = (): void => {
  studioStateStore.set({
    ...studioStateStore.get(),
    isOpen: false,
  });
};

export const studioRollbackErrorStore = atom<string | null>(null);
export const isRollingBackStore = atom<boolean>(false);

/** Requests a workspace file rollback via the gateway port without masking failures. */
export const requestFileRollback = async (
  filePath: string,
  cwd?: string,
): Promise<WorkspaceRollbackResult> => {
  if (!filePath.trim()) {
    const error = 'Rollback failed: empty file path';
    studioRollbackErrorStore.set(error);
    return { ok: false, error };
  }

  isRollingBackStore.set(true);
  studioRollbackErrorStore.set(null);

  try {
    const result = await getWorkspaceGatewayPort().rollbackWorkspaceFile(filePath, cwd);
    if (!result.ok) {
      const errorMessage = result.error ?? `Rollback failed for ${filePath}`;
      studioRollbackErrorStore.set(errorMessage);
      return { ok: false, error: errorMessage };
    }
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Rollback failed';
    rendererLogger.error('[StudioGateway] Rollback error:', error);
    studioRollbackErrorStore.set(errorMessage);
    return { ok: false, error: errorMessage };
  } finally {
    isRollingBackStore.set(false);
  }
};

/** Executes file rollback and returns false if the desktop bridge fails or is unavailable. */
export const rollbackFileChange = async (filePath: string, cwd?: string): Promise<boolean> => {
  const result = await requestFileRollback(filePath, cwd);
  return result.ok;
};

import { atom } from 'nanostores';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import { readScopedSetting } from '../settings/ScopedSettingsStore.js';
import {
  IPC_CHANNELS,
  type FileTreeNode,
  type ReadFileResult,
  type WorkspaceGetDiffResult,
} from '../../../electron/bridge/IpcContracts.js';

// ============================================================================
// NanoStores
// ============================================================================

export const fileTreeStore = atom<readonly FileTreeNode[]>([]);
export const openFilesStore = atom<readonly ReadFileResult[]>([]);
export const activeFileStore = atom<ReadFileResult | null>(null);
export const fileFilterStore = atom<string>('');
export const workspaceDiffStore = atom<WorkspaceGetDiffResult | null>(null);
export const isLoadingTreeStore = atom<boolean>(false);
export const isLoadingDiffStore = atom<boolean>(false);
export const fileTreeErrorStore = atom<string | null>(null);
export const fileOpenErrorStore = atom<string | null>(null);
export const fileSaveErrorStore = atom<string | null>(null);
export const workspaceDiffErrorStore = atom<string | null>(null);
export const workspaceDiffUnavailableStore = atom<boolean>(false);

// ============================================================================
// Actions
// ============================================================================

export async function loadWorkspaceFileTree(rootPath?: string): Promise<void> {
  isLoadingTreeStore.set(true);
  fileTreeErrorStore.set(null);
  try {
    if (!desktopBridge.isElectron) {
      fileTreeStore.set([]);
      return;
    }
    const repoScanEnabled = readScopedSetting('workspace.repo_scan_enabled', true, { scope: 'profile' });
    if (!repoScanEnabled) {
      fileTreeStore.set([]);
      return;
    }
    const tree = await desktopBridge.sendIpc<readonly FileTreeNode[]>(
      IPC_CHANNELS.WORKSPACE_READ_TREE,
      { rootPath, maxDepth: 4 }
    );
    if (!Array.isArray(tree)) {
      throw new Error('Failed to load workspace file tree');
    }
    fileTreeStore.set(tree);
    if (tree.length > 0) {
      const findFirstFile = (nodes: readonly FileTreeNode[]): FileTreeNode | null => {
        for (const node of nodes) {
          if (!node.isDirectory) return node;
          if (node.children) {
            const found = findFirstFile(node.children);
            if (found) return found;
          }
        }
        return null;
      };
      const first = findFirstFile(tree);
      if (first && !activeFileStore.get()) {
        await openFileInEditor(first);
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load workspace file tree';
    console.error('Failed to load workspace file tree:', err);
    fileTreeErrorStore.set(message);
    fileTreeStore.set([]);
  } finally {
    isLoadingTreeStore.set(false);
  }
}

export async function openFileInEditor(
  file: FileTreeNode | { path: string; relativePath?: string; name?: string }
): Promise<void> {
  fileOpenErrorStore.set(null);
  const currentOpen = openFilesStore.get();
  const existing = currentOpen.find((f) => f.path === file.path);
  if (existing) {
    activeFileStore.set(existing);
    return;
  }

  if (!desktopBridge.isElectron) {
    fileOpenErrorStore.set(`Unable to read ${file.path}: desktop host unavailable`);
    return;
  }

  try {
    const result = await desktopBridge.sendIpc<ReadFileResult>(
      IPC_CHANNELS.WORKSPACE_READ_FILE,
      { filePath: file.path }
    );
    if (result && typeof result.content === 'string') {
      openFilesStore.set([...currentOpen, result]);
      activeFileStore.set(result);
      return;
    }
    fileOpenErrorStore.set(`Unable to read ${file.path}: file is unreadable or binary`);
  } catch (err) {
    const message = err instanceof Error ? err.message : `Failed to read ${file.path}`;
    console.error('Failed to read file from disk:', file.path, err);
    fileOpenErrorStore.set(message);
  }
}

export async function saveFileInEditor(filePath: string, content: string): Promise<boolean> {
  fileSaveErrorStore.set(null);
  if (!desktopBridge.isElectron) {
    fileSaveErrorStore.set(`Unable to save ${filePath}: desktop host unavailable`);
    return false;
  }
  try {
    const result = await desktopBridge.sendIpc<{ success?: boolean; error?: string }>(
      IPC_CHANNELS.WORKSPACE_WRITE_FILE ?? 'workspace:write-file',
      { filePath, content }
    );
    if (result && result.success === false) {
      fileSaveErrorStore.set(result.error ?? `Failed to save ${filePath}`);
      return false;
    }
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : `Failed to save ${filePath}`;
    console.error('Failed to save file to disk:', filePath, err);
    fileSaveErrorStore.set(message);
    return false;
  }
}

export function closeFileTab(filePath: string): void {
  const currentOpen = openFilesStore.get();
  const filtered = currentOpen.filter((f) => f.path !== filePath);
  openFilesStore.set(filtered);

  const active = activeFileStore.get();
  if (active && active.path === filePath) {
    if (filtered.length > 0) {
      activeFileStore.set(filtered[filtered.length - 1]);
    } else {
      activeFileStore.set(null);
    }
  }
}

export function selectActiveTab(filePath: string): void {
  const currentOpen = openFilesStore.get();
  const found = currentOpen.find((f) => f.path === filePath);
  if (found) {
    activeFileStore.set(found);
  }
}

export async function loadWorkspaceDiff(cwd?: string): Promise<void> {
  isLoadingDiffStore.set(true);
  workspaceDiffErrorStore.set(null);
  workspaceDiffUnavailableStore.set(false);
  try {
    if (!desktopBridge.isElectron) {
      workspaceDiffUnavailableStore.set(true);
      workspaceDiffStore.set(null);
      return;
    }
    const diff = await desktopBridge.sendIpc<WorkspaceGetDiffResult>(
      IPC_CHANNELS.WORKSPACE_GET_DIFF,
      { cwd }
    );
    if (diff && Array.isArray(diff.files)) {
      workspaceDiffStore.set(diff);
      return;
    }
    workspaceDiffErrorStore.set('Unable to read workspace diff');
    workspaceDiffStore.set(null);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load workspace diff';
    console.error('Failed to load workspace diff:', err);
    workspaceDiffErrorStore.set(message);
    workspaceDiffStore.set(null);
  } finally {
    isLoadingDiffStore.set(false);
  }
}

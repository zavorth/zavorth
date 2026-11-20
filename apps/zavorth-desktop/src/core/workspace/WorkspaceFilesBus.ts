import { atom } from 'nanostores';
import { desktopBridge } from '../bridge/DesktopBridge.js';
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

// ============================================================================
// Actions
// ============================================================================

export async function loadWorkspaceFileTree(rootPath?: string): Promise<void> {
  isLoadingTreeStore.set(true);
  try {
    if (desktopBridge.isElectron) {
      const tree = await desktopBridge.sendIpc<readonly FileTreeNode[]>(
        IPC_CHANNELS.WORKSPACE_READ_TREE,
        { rootPath, maxDepth: 4 }
      );
      if (Array.isArray(tree) && tree.length > 0) {
        fileTreeStore.set(tree);
        // If no file currently active, activate first leaf file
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
        return;
      }
    }
    fileTreeStore.set([]);
  } catch (err) {
    console.error('Failed to load workspace file tree:', err);
    fileTreeStore.set([]);
  } finally {
    isLoadingTreeStore.set(false);
  }
}

export async function openFileInEditor(
  file: FileTreeNode | { path: string; relativePath?: string; name?: string }
): Promise<void> {
  const currentOpen = openFilesStore.get();
  const existing = currentOpen.find((f) => f.path === file.path);
  if (existing) {
    activeFileStore.set(existing);
    return;
  }

  if (desktopBridge.isElectron) {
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
    } catch (err) {
      console.error('Failed to read file from disk:', file.path, err);
    }
  }

  // Create lightweight placeholder if unreadable
  const ext = (file.path.split('.').pop() || 'txt').toLowerCase();
  const relPath = file.relativePath || ('name' in file && file.name ? file.name : file.path);
  const fallbackItem: ReadFileResult = {
    path: file.path,
    relativePath: relPath,
    content: `// Preview of ${relPath}\n// File loaded in Zavorth Sovereign Editor\n`,
    language: ext === 'ts' || ext === 'tsx' ? 'typescript' : ext === 'py' ? 'python' : ext === 'json' ? 'json' : 'plaintext',
    size: 64,
  };
  openFilesStore.set([...currentOpen, fallbackItem]);
  activeFileStore.set(fallbackItem);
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
  try {
    if (desktopBridge.isElectron) {
      const diff = await desktopBridge.sendIpc<WorkspaceGetDiffResult>(
        IPC_CHANNELS.WORKSPACE_GET_DIFF,
        { cwd }
      );
      if (diff && Array.isArray(diff.files)) {
        workspaceDiffStore.set(diff);
        return;
      }
    }
    workspaceDiffStore.set(null);
  } catch (err) {
    console.error('Failed to load workspace diff:', err);
    workspaceDiffStore.set(null);
  } finally {
    isLoadingDiffStore.set(false);
  }
}

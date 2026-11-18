import { atom } from 'nanostores';
import type {
  FileTreeNode,
  ReadFileResult,
  WorkspaceGetDiffResult,
} from '../../../electron/bridge/IpcContracts.js';
import {
  getWorkspaceGatewayPort,
  type WorkspaceWriteResult,
} from '../gateway/IWorkspaceGatewayPort.js';

/** Hard byte ceiling above which renderer skips loading full file contents into memory. */
export const LARGE_FILE_BYTE_LIMIT = 1024 * 1024;

export interface WorkspaceFileDocument extends ReadFileResult {
  readonly isLargeFile?: boolean;
  readonly largeFileReason?: string;
  readonly isDirty?: boolean;
}

export interface WorkspaceFileOpenTarget {
  readonly path: string;
  readonly relativePath?: string;
  readonly name?: string;
  readonly isDirectory?: boolean;
  readonly size?: number;
}

export const fileTreeStore = atom<readonly FileTreeNode[]>([]);
export const openFilesStore = atom<readonly WorkspaceFileDocument[]>([]);
export const activeFileStore = atom<WorkspaceFileDocument | null>(null);
export const fileFilterStore = atom<string>('');
export const workspaceDiffStore = atom<WorkspaceGetDiffResult | null>(null);
export const isLoadingTreeStore = atom<boolean>(false);
export const isLoadingDiffStore = atom<boolean>(false);

export const fileTreeErrorStore = atom<string | null>(null);
export const fileOpenErrorStore = atom<string | null>(null);
export const workspaceDiffErrorStore = atom<string | null>(null);
export const fileSaveErrorStore = atom<string | null>(null);

/** Returns true when a file size exceeds the 1 MB renderer preview threshold. */
export function isLargeWorkspaceFile(sizeBytes: number | undefined): boolean {
  return typeof sizeBytes === 'number' && Number.isFinite(sizeBytes) && sizeBytes > LARGE_FILE_BYTE_LIMIT;
}

function formatErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function formatByteSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes.toFixed(2)} MB`;
}

function inferLanguageFromPath(filePath: string): string {
  const ext = (filePath.split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    md: 'markdown',
    html: 'html',
    css: 'css',
    py: 'python',
    rs: 'rust',
  };
  return map[ext] ?? 'plaintext';
}

function buildLargeFileDocument(
  file: WorkspaceFileOpenTarget,
  sizeBytes: number,
  language?: string,
): WorkspaceFileDocument {
  const relativePath = file.relativePath ?? file.name ?? file.path;
  const reason = `File ${relativePath} (${formatByteSize(sizeBytes)}) exceeds the 1 MB editor guard.`;
  return {
    path: file.path,
    relativePath,
    content: '',
    language: language ?? inferLanguageFromPath(file.path),
    size: sizeBytes,
    isLargeFile: true,
    largeFileReason: reason,
    isDirty: false,
  };
}

function upsertOpenFile(document: WorkspaceFileDocument): void {
  const currentOpen = openFilesStore.get();
  const existingIndex = currentOpen.findIndex((item) => item.path === document.path);
  if (existingIndex >= 0) {
    openFilesStore.set(currentOpen.map((item, idx) => (idx === existingIndex ? document : item)));
  } else {
    openFilesStore.set([...currentOpen, document]);
  }
  activeFileStore.set(document);
}

/** Loads the real workspace file tree from the gateway port (zero hardcoded fallbacks). */
export async function loadWorkspaceFileTree(rootPath?: string): Promise<void> {
  isLoadingTreeStore.set(true);
  fileTreeErrorStore.set(null);

  try {
    const tree = await getWorkspaceGatewayPort().readWorkspaceTree(rootPath, 4);
    fileTreeStore.set(Array.isArray(tree) ? tree : []);
  } catch (error) {
    const message = formatErrorMessage(error, 'Failed to read workspace file tree');
    console.error('[WorkspaceFilesBus] loadWorkspaceFileTree failed:', error);
    fileTreeStore.set([]);
    fileTreeErrorStore.set(message);
  } finally {
    isLoadingTreeStore.set(false);
  }
}

/** Opens a workspace file with >1 MB metadata protection and honest IPC error reporting. */
export async function openFileInEditor(
  file: FileTreeNode | WorkspaceFileOpenTarget,
  rootPath?: string,
): Promise<WorkspaceFileDocument | null> {
  fileOpenErrorStore.set(null);
  if (file.isDirectory) return null;

  const currentOpen = openFilesStore.get();
  const existing = currentOpen.find((item) => item.path === file.path);
  if (existing) {
    activeFileStore.set(existing);
    if (existing.isLargeFile && existing.largeFileReason) {
      fileOpenErrorStore.set(existing.largeFileReason);
    }
    return existing;
  }

  if (isLargeWorkspaceFile(file.size)) {
    const guarded = buildLargeFileDocument(file, file.size as number);
    fileOpenErrorStore.set(guarded.largeFileReason ?? 'File exceeds 1 MB limit');
    upsertOpenFile(guarded);
    return guarded;
  }

  try {
    const loaded = await getWorkspaceGatewayPort().readWorkspaceFile(file.path, rootPath);
    if (isLargeWorkspaceFile(loaded.size)) {
      const guarded = buildLargeFileDocument(file, loaded.size, loaded.language);
      fileOpenErrorStore.set(guarded.largeFileReason ?? 'File exceeds 1 MB limit');
      upsertOpenFile(guarded);
      return guarded;
    }

    const doc: WorkspaceFileDocument = {
      ...loaded,
      isLargeFile: false,
      isDirty: false,
    };
    upsertOpenFile(doc);
    return doc;
  } catch (error) {
    const message = formatErrorMessage(error, `Failed to open ${file.path}`);
    console.error('[WorkspaceFilesBus] openFileInEditor failed:', error);
    fileOpenErrorStore.set(message);
    return null;
  }
}

/** Persists edited file content through the gateway port and updates open tabs on success. */
export async function saveFile(
  filePath: string,
  content: string,
  rootPath?: string,
): Promise<WorkspaceWriteResult> {
  fileSaveErrorStore.set(null);

  if (!filePath.trim()) {
    const error = 'Cannot save file: empty file path';
    fileSaveErrorStore.set(error);
    return { ok: false, error };
  }

  const result = await getWorkspaceGatewayPort().writeWorkspaceFile(filePath, content, rootPath);
  if (!result.ok) {
    const error = result.error ?? `Failed to save ${filePath}`;
    fileSaveErrorStore.set(error);
    return { ok: false, error };
  }

  const nextBytes = new TextEncoder().encode(content).byteLength;
  const currentOpen = openFilesStore.get();
  const nextOpen = currentOpen.map((item) =>
    item.path === filePath
      ? {
          ...item,
          content,
          size: nextBytes,
          isDirty: false,
        }
      : item,
  );
  openFilesStore.set(nextOpen);

  const active = activeFileStore.get();
  if (active && active.path === filePath) {
    activeFileStore.set({
      ...active,
      content,
      size: nextBytes,
      isDirty: false,
    });
  }

  return { ok: true };
}

export function closeFileTab(filePath: string): void {
  const currentOpen = openFilesStore.get();
  const filtered = currentOpen.filter((item) => item.path !== filePath);
  openFilesStore.set(filtered);

  const active = activeFileStore.get();
  if (active && active.path === filePath) {
    activeFileStore.set(filtered.length > 0 ? filtered[filtered.length - 1] ?? null : null);
  }
}

export function selectActiveTab(filePath: string): void {
  const found = openFilesStore.get().find((item) => item.path === filePath);
  if (found) {
    activeFileStore.set(found);
  }
}

/** Loads real workspace git diff via the gateway port (zero hardcoded diff fallbacks). */
export async function loadWorkspaceDiff(cwd?: string): Promise<void> {
  isLoadingDiffStore.set(true);
  workspaceDiffErrorStore.set(null);

  try {
    const diff = await getWorkspaceGatewayPort().getWorkspaceDiff(cwd);
    workspaceDiffStore.set(diff);
  } catch (error) {
    const message = formatErrorMessage(error, 'Failed to load workspace diff');
    console.error('[WorkspaceFilesBus] loadWorkspaceDiff failed:', error);
    workspaceDiffStore.set(null);
    workspaceDiffErrorStore.set(message);
  } finally {
    isLoadingDiffStore.set(false);
  }
}

/** Resets all workspace file atoms during automated tests. */
export function resetWorkspaceFilesForTests(): void {
  fileTreeStore.set([]);
  openFilesStore.set([]);
  activeFileStore.set(null);
  fileFilterStore.set('');
  workspaceDiffStore.set(null);
  isLoadingTreeStore.set(false);
  isLoadingDiffStore.set(false);
  fileTreeErrorStore.set(null);
  fileOpenErrorStore.set(null);
  workspaceDiffErrorStore.set(null);
  fileSaveErrorStore.set(null);
}

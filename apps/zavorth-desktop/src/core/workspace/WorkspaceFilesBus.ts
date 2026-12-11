import { atom } from 'nanostores';
import type {
  FileTreeNode,
  ReadFileResult,
  WorkspaceGetDiffResult,
  WorkspaceSearchMatch,
} from '../../../electron/bridge/IpcContracts.js';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import {
  getWorkspaceGatewayPort,
  type WorkspaceWriteResult,
} from '../gateway/IWorkspaceGatewayPort.js';
import { rendererLogger } from '../logging/rendererLogger.js';

/** Hard byte ceiling above which renderer skips loading full file contents into memory. */
export const LARGE_FILE_BYTE_LIMIT = 1024 * 1024;

export interface WorkspaceFileDocument extends ReadFileResult {
  readonly isLargeFile?: boolean;
  readonly largeFileReason?: string;
  readonly isDirty?: boolean;
  readonly diskModifiedExternally?: boolean;
  readonly diskConflictContent?: string;
}

export interface SaveFileWithConflictResult extends WorkspaceWriteResult {
  readonly conflict?: boolean;
  readonly diskContent?: string;
  readonly diskMtimeMs?: number;
  readonly mtimeMs?: number;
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
export const workspaceGrepResultsStore = atom<readonly WorkspaceSearchMatch[]>([]);
export const isLoadingTreeStore = atom<boolean>(false);
export const isLoadingDiffStore = atom<boolean>(false);
export const isSearchingGrepStore = atom<boolean>(false);

export const fileTreeErrorStore = atom<string | null>(null);
export const fileOpenErrorStore = atom<string | null>(null);
export const workspaceDiffErrorStore = atom<string | null>(null);
export const workspaceDiffUnavailableStore = atom<boolean>(false);
export const fileSaveErrorStore = atom<string | null>(null);
export const workspaceGrepErrorStore = atom<string | null>(null);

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

function updateMatchingDocument(
  filePath: string,
  updater: (doc: WorkspaceFileDocument) => WorkspaceFileDocument,
): void {
  const currentOpen = openFilesStore.get();
  let updated: WorkspaceFileDocument | null = null;
  const nextOpen = currentOpen.map((item) => {
    if (item.path !== filePath) return item;
    updated = updater(item);
    return updated;
  });
  if (updated) {
    openFilesStore.set(nextOpen);
  }

  const active = activeFileStore.get();
  if (active && active.path === filePath) {
    activeFileStore.set(updated ?? updater(active));
  }
}

async function readFileFromDiskOrPort(filePath: string, rootPath?: string): Promise<ReadFileResult> {
  if (desktopBridge.isElectron) {
    return desktopBridge.readWorkspaceFile({ filePath, rootPath });
  }
  return getWorkspaceGatewayPort().readWorkspaceFile(filePath, rootPath);
}

/** Loads the real workspace file tree from the gateway port (zero hardcoded fallbacks). */
export async function loadWorkspaceFileTree(rootPath?: string): Promise<void> {
  if (!desktopBridge.isElectron && !getWorkspaceGatewayPort().isLive()) {
    fileTreeStore.set([]);
    isLoadingTreeStore.set(false);
    return;
  }
  isLoadingTreeStore.set(true);
  fileTreeErrorStore.set(null);

  try {
    const tree = await getWorkspaceGatewayPort().readWorkspaceTree(rootPath, 4);
    fileTreeStore.set(Array.isArray(tree) ? tree : []);
  } catch (error) {
    const message = formatErrorMessage(error, 'Failed to read workspace file tree');
    rendererLogger.error('[WorkspaceFilesBus] loadWorkspaceFileTree failed:', error);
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
      diskModifiedExternally: false,
      diskConflictContent: undefined,
    };
    upsertOpenFile(doc);
    return doc;
  } catch (error) {
    const base = formatErrorMessage(error, `Failed to open ${file.relativePath ?? file.path}`);
    const label = file.relativePath ?? file.path;
    const message = base.includes(label) ? base : `${base} (${label})`;
    rendererLogger.error('[WorkspaceFilesBus] openFileInEditor failed:', error);
    fileOpenErrorStore.set(message);
    return null;
  }
}

/** Updates an open file's in-memory content and marks it dirty in openFilesStore and activeFileStore. */
export function updateOpenFileContent(filePath: string, nextContent: string): void {
  const nextBytes = new TextEncoder().encode(nextContent).byteLength;
  updateMatchingDocument(filePath, (doc) => ({
    ...doc,
    content: nextContent,
    size: nextBytes,
    isDirty: true,
  }));
}

/** Reloads a file from disk, discarding local dirty state and clearing any disk conflict markers. */
export async function reloadFileFromDisk(
  filePath: string,
  rootPath?: string,
): Promise<WorkspaceFileDocument | null> {
  fileOpenErrorStore.set(null);
  fileSaveErrorStore.set(null);

  if (!filePath.trim()) {
    const error = 'Cannot reload file: empty file path';
    fileOpenErrorStore.set(error);
    return null;
  }

  try {
    const loaded = await readFileFromDiskOrPort(filePath, rootPath);
    if (isLargeWorkspaceFile(loaded.size)) {
      const guarded = buildLargeFileDocument(
        { path: loaded.path, relativePath: loaded.relativePath, size: loaded.size },
        loaded.size,
        loaded.language,
      );
      fileOpenErrorStore.set(guarded.largeFileReason ?? 'File exceeds 1 MB limit');
      upsertOpenFile(guarded);
      return guarded;
    }

    const doc: WorkspaceFileDocument = {
      ...loaded,
      isLargeFile: false,
      isDirty: false,
      diskModifiedExternally: false,
      diskConflictContent: undefined,
    };

    const currentOpen = openFilesStore.get();
    const existingIndex = currentOpen.findIndex((item) => item.path === filePath || item.path === doc.path);
    if (existingIndex >= 0) {
      openFilesStore.set(currentOpen.map((item, idx) => (idx === existingIndex ? doc : item)));
      const active = activeFileStore.get();
      if (active && (active.path === filePath || active.path === doc.path)) {
        activeFileStore.set(doc);
      }
    } else {
      upsertOpenFile(doc);
    }

    return doc;
  } catch (error) {
    const message = formatErrorMessage(error, `Failed to reload ${filePath}`);
    rendererLogger.error('[WorkspaceFilesBus] reloadFileFromDisk failed:', error);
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
    const rawError = result.error ?? `Failed to save ${filePath}`;
    const error = rawError.includes(filePath) ? rawError : `${rawError} (${filePath})`;
    fileSaveErrorStore.set(error);
    return { ok: false, error };
  }

  const nextBytes = new TextEncoder().encode(content).byteLength;
  updateMatchingDocument(filePath, (doc) => ({
    ...doc,
    content,
    size: nextBytes,
    isDirty: false,
    diskModifiedExternally: false,
    diskConflictContent: undefined,
  }));

  return { ok: true };
}

/** Saves file content through the active workspace port and returns true only when persisted. */
export async function saveFileInEditor(
  filePath: string,
  content: string,
  rootPath?: string,
): Promise<boolean> {
  const result = await saveFile(filePath, content, rootPath);
  return result.ok;
}

/**
 * Saves file content after verifying the on-disk mtimeMs matches `expectedMtimeMs`.
 * Returns `{ ok: false, conflict: true, diskContent, diskMtimeMs }` without overwriting if changed externally.
 */
export async function saveFileWithConflictCheck(
  filePath: string,
  content: string,
  expectedMtimeMs?: number,
  rootPath?: string,
): Promise<SaveFileWithConflictResult> {
  fileSaveErrorStore.set(null);

  if (!filePath.trim()) {
    const error = 'Cannot save file: empty file path';
    fileSaveErrorStore.set(error);
    return { ok: false, error };
  }

  if (typeof expectedMtimeMs === 'number' && Number.isFinite(expectedMtimeMs)) {
    let diskFile: ReadFileResult;
    try {
      diskFile = await readFileFromDiskOrPort(filePath, rootPath);
    } catch (error) {
      const message = formatErrorMessage(error, `Failed to verify ${filePath} before saving`);
      rendererLogger.error('[WorkspaceFilesBus] saveFileWithConflictCheck stat failed:', error);
      fileSaveErrorStore.set(message);
      return { ok: false, error: message };
    }

    if (typeof diskFile.mtimeMs === 'number' && diskFile.mtimeMs !== expectedMtimeMs) {
      const conflictError = `File ${filePath} was modified externally on disk.`;
      fileSaveErrorStore.set(conflictError);
      updateMatchingDocument(filePath, (doc) => ({
        ...doc,
        diskModifiedExternally: true,
        diskConflictContent: diskFile.content,
      }));
      return {
        ok: false,
        conflict: true,
        diskContent: diskFile.content,
        diskMtimeMs: diskFile.mtimeMs,
        error: conflictError,
      };
    }
  }

  const writeResult = await saveFile(filePath, content, rootPath);
  if (!writeResult.ok) {
    return writeResult;
  }

  let refreshedMtimeMs: number | undefined;
  if (desktopBridge.isElectron) {
    try {
      const refreshed = await desktopBridge.readWorkspaceFile({ filePath, rootPath });
      refreshedMtimeMs = refreshed.mtimeMs;
    } catch (error: unknown) {
      rendererLogger.warn('[WorkspaceFilesBus] Post-save mtime refresh failed:', error);
    }
  }

  if (typeof refreshedMtimeMs === 'number') {
    updateMatchingDocument(filePath, (doc) => ({
      ...doc,
      mtimeMs: refreshedMtimeMs,
      diskModifiedExternally: false,
      diskConflictContent: undefined,
    }));
  }

  return {
    ok: true,
    ...(typeof refreshedMtimeMs === 'number' ? { mtimeMs: refreshedMtimeMs } : {}),
  };
}

/** Searches workspace text files via Electron IPC (`workspace:search-content`), degrading cleanly outside Electron. */
export async function searchWorkspaceGrep(
  query: string,
  rootPath?: string,
): Promise<readonly WorkspaceSearchMatch[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    workspaceGrepResultsStore.set([]);
    workspaceGrepErrorStore.set(null);
    return [];
  }

  isSearchingGrepStore.set(true);
  workspaceGrepErrorStore.set(null);

  try {
    if (!desktopBridge.isElectron) {
      const offlineMsg = 'Workspace content search requires the desktop Electron bridge.';
      workspaceGrepResultsStore.set([]);
      workspaceGrepErrorStore.set(offlineMsg);
      return [];
    }

    const matches = await desktopBridge.searchWorkspaceContent({
      query: trimmed,
      rootPath,
    });
    workspaceGrepResultsStore.set(matches);
    return matches;
  } catch (error) {
    const message = formatErrorMessage(error, 'Failed to search workspace content');
    rendererLogger.error('[WorkspaceFilesBus] searchWorkspaceGrep failed:', error);
    workspaceGrepResultsStore.set([]);
    workspaceGrepErrorStore.set(message);
    return [];
  } finally {
    isSearchingGrepStore.set(false);
  }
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
  workspaceDiffUnavailableStore.set(false);

  try {
    if (!desktopBridge.isElectron && !getWorkspaceGatewayPort().isLive()) {
      workspaceDiffUnavailableStore.set(true);
      workspaceDiffStore.set(null);
      return;
    }
    const diff = await getWorkspaceGatewayPort().getWorkspaceDiff(cwd);
    if (!diff) {
      workspaceDiffUnavailableStore.set(true);
      workspaceDiffStore.set(null);
      return;
    }
    workspaceDiffStore.set(diff);
  } catch (error) {
    const message = formatErrorMessage(error, 'Failed to load workspace diff');
    rendererLogger.error('[WorkspaceFilesBus] loadWorkspaceDiff failed:', error);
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
  workspaceGrepResultsStore.set([]);
  isLoadingTreeStore.set(false);
  isLoadingDiffStore.set(false);
  isSearchingGrepStore.set(false);
  fileTreeErrorStore.set(null);
  fileOpenErrorStore.set(null);
  workspaceDiffErrorStore.set(null);
  fileSaveErrorStore.set(null);
  workspaceGrepErrorStore.set(null);
}

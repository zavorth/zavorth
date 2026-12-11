import { atom } from 'nanostores';
import { desktopBridge } from '../bridge/DesktopBridge.js';
import {
  IPC_CHANNELS,
  type WorkspaceGitOpPayload,
  type WorkspaceGitOpResult,
  type WorkspaceGitWorktreeInfo,
} from '../../../electron/bridge/IpcContracts.js';
import { rendererLogger } from '../logging/rendererLogger.js';

export type { WorkspaceGitWorktreeInfo };

// ============================================================================
// Stores
// ============================================================================

/** Per-cwd recorded list of isolated git worktrees. */
export const $worktreesByCwd = atom<Readonly<Record<string, readonly WorkspaceGitWorktreeInfo[]>>>({});

/** Active working directory keyed by surface or panel id. */
export const $activeCwdByPanel = atom<Readonly<Record<string, string>>>({});

// ============================================================================
// Bridge Invocation Helper
// ============================================================================

async function invokeGitOp(payload: WorkspaceGitOpPayload): Promise<WorkspaceGitOpResult> {
  const bridge = desktopBridge as unknown as {
    invoke?: (channel: string, payload: unknown) => Promise<WorkspaceGitOpResult>;
    ipcInvoke?: <R, P>(channel: string, payload?: P) => Promise<R>;
    workspaceGitOp?: (payload: WorkspaceGitOpPayload) => Promise<WorkspaceGitOpResult>;
  };

  if (typeof bridge.invoke === 'function') {
    return bridge.invoke(IPC_CHANNELS.WORKSPACE_GIT_OP, payload);
  }
  if (typeof bridge.workspaceGitOp === 'function') {
    return bridge.workspaceGitOp(payload);
  }
  if (typeof bridge.ipcInvoke === 'function') {
    return bridge.ipcInvoke<WorkspaceGitOpResult, WorkspaceGitOpPayload>(
      IPC_CHANNELS.WORKSPACE_GIT_OP,
      payload,
    );
  }

  return { ok: false, op: payload.op, error: 'Desktop bridge is not available' };
}

// ============================================================================
// Worktree Operations
// ============================================================================

/** Refreshes and returns the real list of git worktrees for the given cwd. */
export async function refreshWorktrees(cwd: string): Promise<readonly WorkspaceGitWorktreeInfo[]> {
  const normalized = cwd.trim();
  if (!normalized) return [];

  try {
    const result = await invokeGitOp({
      op: 'worktree',
      cwd: normalized,
      action: 'list',
    });

    const worktrees = result.worktrees ?? [];
    $worktreesByCwd.set({
      ...$worktreesByCwd.get(),
      [normalized]: worktrees,
    });
    return worktrees;
  } catch (error) {
    rendererLogger.error(`[codingStatusStore] Failed to refresh worktrees for ${normalized}:`, error);
    return $worktreesByCwd.get()[normalized] ?? [];
  }
}

/** Creates an isolated worktree with a new branch in the given repo cwd. */
export async function createWorktree(
  cwd: string,
  branchName: string,
): Promise<WorkspaceGitWorktreeInfo | null> {
  const normalized = cwd.trim();
  const branch = branchName.trim();
  if (!normalized || !branch) return null;

  try {
    const result = await invokeGitOp({
      op: 'worktree',
      cwd: normalized,
      action: 'add',
      branch,
    });

    if (!result.ok) {
      rendererLogger.warn(`[codingStatusStore] createWorktree returned error:`, result.error);
      return null;
    }

    const refreshed = await refreshWorktrees(normalized);
    const created =
      refreshed.find((w) => w.branch === branch || (result.worktree && w.path === result.worktree.path)) ??
      (result.worktree
        ? {
            path: result.worktree.path,
            branch: result.worktree.branch,
            isMain: false,
            detached: false,
            locked: false,
          }
        : null);

    return created;
  } catch (error) {
    rendererLogger.error(`[codingStatusStore] Failed to create worktree for ${normalized}:`, error);
    return null;
  }
}

/** Removes an existing isolated worktree path. */
export async function removeWorktree(
  cwd: string,
  worktreePath: string,
  force = false,
): Promise<boolean> {
  const normalized = cwd.trim();
  const targetPath = worktreePath.trim();
  if (!normalized || !targetPath) return false;

  try {
    const result = await invokeGitOp({
      op: 'worktree',
      cwd: normalized,
      action: 'remove',
      worktreePath: targetPath,
      force,
    });

    if (result.ok) {
      await refreshWorktrees(normalized);
      return true;
    }
    return false;
  } catch (error) {
    rendererLogger.error(`[codingStatusStore] Failed to remove worktree ${targetPath}:`, error);
    return false;
  }
}

// ============================================================================
// Panel CWD Accessors
// ============================================================================

export function setActiveCwdForPanel(panelId: string, cwd: string): void {
  $activeCwdByPanel.set({
    ...$activeCwdByPanel.get(),
    [panelId]: cwd.trim(),
  });
}

export function getActiveCwdForPanel(panelId: string, fallbackCwd = ''): string {
  return $activeCwdByPanel.get()[panelId] ?? fallbackCwd;
}

// ============================================================================
// Test Lifecycle Reset
// ============================================================================

export function resetCodingStatusStoreForTests(): void {
  $worktreesByCwd.set({});
  $activeCwdByPanel.set({});
}

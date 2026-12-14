import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  $repoBranchesByCwd,
  loadRepoBranches,
  resetCodingStatusStoreForTests,
  switchRepoBranch,
} from '../src/core/workspace/codingStatusStore.js';
import {
  filterRepoBranches,
  localRepoBranches,
  orderRepoBranches,
  repoBranchRole,
} from '../src/core/composer/branchSwitcher.js';
import {
  IPC_CHANNELS,
  type WorkspaceGitBranchInfo,
  type WorkspaceGitOpResult,
} from '../src/core/contracts/IpcContracts.js';

function branch(
  name: string,
  overrides: Partial<WorkspaceGitBranchInfo> = {},
): WorkspaceGitBranchInfo {
  return {
    name,
    checkedOut: false,
    isDefault: false,
    isRemote: false,
    worktreePath: null,
    ...overrides,
  };
}

function branchList(...names: string[]): WorkspaceGitBranchInfo[] {
  return names.map((name) => branch(name));
}

beforeEach(() => {
  resetCodingStatusStoreForTests();
});

afterEach(() => {
  delete (window as { zavorthDesktop?: unknown }).zavorthDesktop;
  vi.restoreAllMocks();
  resetCodingStatusStoreForTests();
});

describe('repo branch picker view', () => {
  it('offers local branches only and keeps the host order', () => {
    const branches = [
      branch('main'),
      branch('origin/main', { isRemote: true }),
      branch('feat/ui'),
    ];
    expect(localRepoBranches(branches).map((item) => item.name)).toEqual(['main', 'feat/ui']);
    expect(orderRepoBranches(branches, null).map((item) => item.name)).toEqual([
      'main',
      'origin/main',
      'feat/ui',
    ]);
  });

  it('puts the current checkout first without dropping the rest', () => {
    expect(
      orderRepoBranches(branchList('main', 'feat/ui', 'fix/tests'), 'feat/ui').map(
        (item) => item.name,
      ),
    ).toEqual(['feat/ui', 'main', 'fix/tests']);
  });

  it('filters case-insensitively and from the local set only', () => {
    const branches = [
      branch('main'),
      branch('Feat/UI-Polish'),
      branch('origin/feat/ui-polish', { isRemote: true }),
    ];
    expect(filterRepoBranches(branches, '  FEAT  ', 'main').map((item) => item.name)).toEqual([
      'Feat/UI-Polish',
    ]);
    expect(filterRepoBranches(branches, '', 'main').map((item) => item.name)).toEqual([
      'main',
      'Feat/UI-Polish',
    ]);
  });

  it('classifies current, worktree-owned, and switchable rows', () => {
    expect(repoBranchRole(branch('main'), 'main')).toBe('current');
    expect(
      repoBranchRole(branch('feat/x', { checkedOut: true, worktreePath: '/repo/.worktrees/x' }), 'main'),
    ).toBe('worktree');
    expect(repoBranchRole(branch('fix/y'), 'main')).toBe('switchable');
  });
});

describe('repo branch host seam', () => {
  it('lists branches through the shared git op and publishes the snapshot', async () => {
    const ipcInvoke = vi.fn().mockResolvedValue({
      ok: true,
      op: 'branches',
      branch: 'feat/ui',
      branches: [branch('main'), branch('feat/ui')],
    } satisfies WorkspaceGitOpResult);
    (window as { zavorthDesktop?: unknown }).zavorthDesktop = { ipcInvoke };

    const snapshot = await loadRepoBranches(' /repo ');

    expect(ipcInvoke).toHaveBeenCalledWith(IPC_CHANNELS.WORKSPACE_GIT_OP, {
      op: 'branches',
      cwd: '/repo',
      action: 'list',
    });
    expect(snapshot.currentBranch).toBe('feat/ui');
    expect($repoBranchesByCwd.get()['/repo']?.branches.map((item) => item.name)).toEqual([
      'main',
      'feat/ui',
    ]);
  });

  it('switches through the same op and refreshes the cache afterwards', async () => {
    const ipcInvoke = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, op: 'branches', branch: 'feat/ui' })
      .mockResolvedValueOnce({
        ok: true,
        op: 'branches',
        branch: 'feat/ui',
        branches: [branch('main'), branch('feat/ui')],
      });
    (window as { zavorthDesktop?: unknown }).zavorthDesktop = { ipcInvoke };

    expect(await switchRepoBranch('/repo', ' feat/ui ')).toBe(true);
    expect(ipcInvoke).toHaveBeenNthCalledWith(1, IPC_CHANNELS.WORKSPACE_GIT_OP, {
      op: 'branches',
      cwd: '/repo',
      action: 'switch',
      branch: 'feat/ui',
    });
    expect(ipcInvoke).toHaveBeenNthCalledWith(2, IPC_CHANNELS.WORKSPACE_GIT_OP, {
      op: 'branches',
      cwd: '/repo',
      action: 'list',
    });
    expect($repoBranchesByCwd.get()['/repo']?.currentBranch).toBe('feat/ui');
  });

  it('reports a refused switch and leaves the cached snapshot alone', async () => {
    (window as { zavorthDesktop?: unknown }).zavorthDesktop = {
      ipcInvoke: vi.fn().mockResolvedValue({
        ok: true,
        op: 'branches',
        branch: 'main',
        branches: [branch('main'), branch('dirty/other')],
      }),
    };
    await loadRepoBranches('/repo');

    (window as { zavorthDesktop?: unknown }).zavorthDesktop = {
      ipcInvoke: vi.fn().mockResolvedValue({ ok: false, op: 'branches', error: 'dirty tree' }),
    };
    expect(await switchRepoBranch('/repo', 'dirty/other')).toBe(false);
    expect($repoBranchesByCwd.get()['/repo']?.currentBranch).toBe('main');
  });

  it('lets only the newest listing publish when responses arrive out of order', async () => {
    let resolveFirst: (result: WorkspaceGitOpResult) => void = () => {};
    let resolveSecond: (result: WorkspaceGitOpResult) => void = () => {};
    const ipcInvoke = vi
      .fn()
      .mockImplementationOnce(() => new Promise<WorkspaceGitOpResult>((resolve) => {
        resolveFirst = resolve;
      }))
      .mockImplementationOnce(() => new Promise<WorkspaceGitOpResult>((resolve) => {
        resolveSecond = resolve;
      }));
    (window as { zavorthDesktop?: unknown }).zavorthDesktop = { ipcInvoke };

    const first = loadRepoBranches('/repo');
    const second = loadRepoBranches('/repo');

    resolveSecond({ ok: true, op: 'branches', branch: 'new', branches: [branch('new')] });
    await second;
    resolveFirst({ ok: true, op: 'branches', branch: 'old', branches: [branch('old')] });
    await first;

    expect($repoBranchesByCwd.get()['/repo']?.currentBranch).toBe('new');
  });

  it('fails closed without a desktop bridge', async () => {
    const snapshot = await loadRepoBranches('/repo');
    expect(snapshot.ok).toBe(false);
    expect(snapshot.branches).toEqual([]);
  });
});

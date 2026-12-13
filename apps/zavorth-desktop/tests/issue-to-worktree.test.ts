import { describe, it, expect } from 'vitest';
import {
  buildIssueWorktreeSpec,
  startIssueInWorktree,
} from '../src/core/workspace/issueToWorktreeService';
import { GitForgeRegistry } from '../electron/services/GitForgeAdapter';
import type { WorkspaceGitOpPayload } from '../src/core/contracts/IpcContracts';

describe('Wave 4 — Issue Tracker to Worktree + Linked Session', () => {
  it('builds deterministic sanitized branch, worktree name, and initial prompt from an issue', () => {
    const spec = buildIssueWorktreeSpec({
      number: 42,
      title: 'Fix SQLite WAL Lock on Windows!',
      url: 'https://github.com/org/repo/issues/42',
      state: 'OPEN',
      labels: ['bug', 'storage'],
    });

    expect(spec.worktreeName).toBe('issue-42-fix-sqlite-wal-lock-on-windows');
    expect(spec.branchName).toBe('issue/42-fix-sqlite-wal-lock-on-windows');
    expect(spec.sessionTitle).toBe('#42 Fix SQLite WAL Lock on Windows!');
    expect(spec.initialPrompt).toContain('Issue #42');
    expect(spec.initialPrompt).toContain('bug, storage');
  });

  it('creates an isolated worktree and links a session in one step', async () => {
    const recordedOps: WorkspaceGitOpPayload[] = [];
    const createdSessions: Array<{ title: string; cwd: string; initialPrompt: string }> = [];

    const result = await startIssueInWorktree(
      {
        number: 108,
        title: 'Add dark theme contrast tokens',
        url: 'https://github.com/org/repo/issues/108',
        state: 'OPEN',
        labels: ['ui'],
      },
      {
        cwd: '/repo',
        workspaceGitOp: async (payload) => {
          recordedOps.push(payload);
          return {
            ok: true,
            op: 'worktree',
            worktree: {
              path: '/repo/.worktrees/issue-108-add-dark-theme-contrast-tokens',
              branch: 'issue/108-add-dark-theme-contrast-tokens',
              repoRoot: '/repo',
            },
          };
        },
        createLinkedSession: (input) => {
          createdSessions.push(input);
          return 'sess-108';
        },
      },
    );

    expect(result.ok).toBe(true);
    expect(result.worktreePath).toBe('/repo/.worktrees/issue-108-add-dark-theme-contrast-tokens');
    expect(result.sessionId).toBe('sess-108');
    expect(recordedOps).toHaveLength(1);
    expect(createdSessions).toHaveLength(1);
    expect(createdSessions[0]?.cwd).toBe('/repo/.worktrees/issue-108-add-dark-theme-contrast-tokens');
  });

  it('reports honest errors when worktree creation fails', async () => {
    const result = await startIssueInWorktree(
      {
        number: 99,
        title: 'Broken worktree',
        url: '',
        state: 'OPEN',
        labels: [],
      },
      {
        workspaceGitOp: async () => ({
          ok: false,
          op: 'worktree',
          error: 'Branch already checked out',
        }),
      },
    );

    expect(result.ok).toBe(false);
    expect(result.error).toBe('Branch already checked out');
  });

  it('resolves GitHub, GitLab, and custom pluggable forge adapters dynamically by remote URL', () => {
    const registry = new GitForgeRegistry();
    expect(registry.resolveForRemoteUrl('https://github.com/org/repo.git').id).toBe('github-cli');
    expect(registry.resolveForRemoteUrl('git@gitlab.com:org/repo.git').id).toBe('gitlab-cli');

    registry.register({
      id: 'gitea-custom',
      displayName: 'Gitea Custom',
      matchesRemoteUrl: (url) => url.includes('code.internal.local'),
      createPullRequest: async () => ({ prUrl: 'https://code.internal.local/pr/1' }),
      listIssues: async () => [],
    });
    expect(registry.resolveForRemoteUrl('https://code.internal.local/team/app.git').id).toBe('gitea-custom');
  });
});

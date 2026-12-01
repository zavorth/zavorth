import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getWorkspaceGitDiff,
  type GitCommandRunner,
} from '../electron/bridge/WorkspaceGitDiff';

type GitResult = { readonly error?: Error; readonly stdout?: string };

const runCommand = vi.fn<GitCommandRunner>();

function mockGit(results: Readonly<Record<string, GitResult>>): void {
  runCommand.mockImplementation(async (command: string) => {
    const result = results[command];
    if (!result) throw new Error(`Unexpected Git command: ${command}`);
    if (result.error) throw result.error;
    return result.stdout ?? '';
  });
}

beforeEach(() => {
  runCommand.mockReset();
});

describe('workspace Git diff facts', () => {
  it('rejects branch discovery failures instead of inventing main and a clean diff', async () => {
    mockGit({
      'git rev-parse --abbrev-ref HEAD': { error: new Error('fatal: not a git repository') },
    });

    await expect(getWorkspaceGitDiff('C:/missing-repo', runCommand)).rejects.toThrow('fatal: not a git repository');
    expect(runCommand).toHaveBeenCalledTimes(1);
  });

  it('rejects a failed primary diff instead of returning an empty successful result', async () => {
    mockGit({
      'git rev-parse --abbrev-ref HEAD': { stdout: 'feature/f2\n' },
      'git diff HEAD': { error: new Error('fatal: bad revision HEAD') },
    });

    await expect(getWorkspaceGitDiff('C:/repo', runCommand)).rejects.toThrow('fatal: bad revision HEAD');
    expect(runCommand.mock.calls.map(([command]) => command)).toEqual([
      'git rev-parse --abbrev-ref HEAD',
      'git diff HEAD',
    ]);
  });

  it('rejects a failed unstaged fallback rather than reporting zero changes', async () => {
    mockGit({
      'git rev-parse --abbrev-ref HEAD': { stdout: 'main\n' },
      'git diff HEAD': { stdout: '' },
      'git diff': { error: new Error('diff failed') },
    });

    await expect(getWorkspaceGitDiff('C:/repo', runCommand)).rejects.toThrow('diff failed');
    expect(runCommand).toHaveBeenCalledTimes(3);
  });

  it('returns a legitimate clean diff only after both diff commands succeed empty', async () => {
    mockGit({
      'git rev-parse --abbrev-ref HEAD': { stdout: 'main\n' },
      'git diff HEAD': { stdout: '' },
      'git diff': { stdout: '' },
    });

    await expect(getWorkspaceGitDiff('C:/repo', runCommand)).resolves.toEqual({
      branch: 'main',
      files: [],
      totalAdditions: 0,
      totalDeletions: 0,
    });
  });

  it('preserves parsed file and line facts from a successful diff', async () => {
    mockGit({
      'git rev-parse --abbrev-ref HEAD': { stdout: 'feature/f2\n' },
      'git diff HEAD': {
        stdout: [
          'diff --git a/src/example.ts b/src/example.ts',
          'index 1111111..2222222 100644',
          '--- a/src/example.ts',
          '+++ b/src/example.ts',
          '@@ -1,2 +1,2 @@',
          ' const kept = true;',
          '-const oldValue = 1;',
          '+const newValue = 2;',
          '',
        ].join('\n'),
      },
    });

    const result = await getWorkspaceGitDiff('C:/repo', runCommand);
    expect(result).toMatchObject({
      branch: 'feature/f2',
      totalAdditions: 1,
      totalDeletions: 1,
      files: [{
        file: 'src/example.ts',
        additions: 1,
        deletions: 1,
        hunks: [
          { oldLine: 1, newLine: 1, type: 'context', content: 'const kept = true;' },
          { oldLine: 2, newLine: 2, type: 'del', content: 'const oldValue = 1;' },
          { oldLine: 3, newLine: 2, type: 'add', content: 'const newValue = 2;' },
        ],
      }],
    });
    expect(runCommand).toHaveBeenCalledTimes(2);
  });
});

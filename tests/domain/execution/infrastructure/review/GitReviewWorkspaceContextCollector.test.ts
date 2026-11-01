import {
  buildGitDiffArgs,
  collectGitWorkspaceReviewContext,
  parseGitFiles,
  type GitCommandRunner,
} from '../../../../../src/domain/execution/infrastructure/review/GitReviewWorkspaceContextCollector.js';

function runner(responses: Record<string, { exitCode?: number; stdout: string }>): GitCommandRunner {
  return async (command, args) => {
    const key = `${command} ${args.join(' ')}`;
    const response = responses[key];
    if (!response) {
      return { exitCode: 1, stdout: '', stderr: `unexpected command: ${key}` };
    }
    return { exitCode: response.exitCode ?? 0, stdout: response.stdout, stderr: '' };
  };
}

describe('GitReviewWorkspaceContextCollector', () => {
  it('collects files and diff text from read-only git commands', async () => {
    const git = runner({
      'git diff HEAD': { stdout: 'diff --git a/src/a.ts b/src/a.ts\n+const a = 1;' },
      'git diff --name-status HEAD': { stdout: 'M\tsrc/a.ts\n' },
      'git diff --numstat HEAD': { stdout: '1\t0\tsrc/a.ts\n' },
    });

    const context = await collectGitWorkspaceReviewContext({ workspace: 'C:/repo', runner: git });

    expect(context).toEqual({
      collectedFromGit: true,
      diffText: expect.stringContaining('const a = 1;'),
      files: [expect.objectContaining({
        path: 'src/a.ts',
        status: 'modified',
        additions: 1,
        deletions: 0,
        language: 'ts',
      })],
    });
  });

  it('never issues a mutating git command', async () => {
    const seen: string[] = [];
    const git: GitCommandRunner = async (command, args) => {
      seen.push(`${command} ${args.join(' ')}`);
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    await collectGitWorkspaceReviewContext({ workspace: 'C:/repo', runner: git });

    expect(seen.every((entry) => entry.startsWith('git diff'))).toBe(true);
  });

  it('degrades to an empty context when git is unavailable', async () => {
    const git: GitCommandRunner = async () => ({ exitCode: 128, stdout: '', stderr: 'not a git repository' });

    await expect(collectGitWorkspaceReviewContext({ workspace: 'C:/nowhere', runner: git }))
      .resolves.toEqual({ files: [], diffText: '', collectedFromGit: false });
  });

  it('degrades to an empty context when the runner throws', async () => {
    const git: GitCommandRunner = async () => {
      throw new Error('spawn failed');
    };

    await expect(collectGitWorkspaceReviewContext({ workspace: 'C:/repo', runner: git }))
      .resolves.toEqual({ files: [], diffText: '', collectedFromGit: false });
  });

  it('honours an explicit base and target ref', async () => {
    expect(buildGitDiffArgs('main', 'feature')).toEqual(['diff', 'main...feature']);
    expect(buildGitDiffArgs('main', null)).toEqual(['diff', 'main']);
    expect(buildGitDiffArgs(null, null)).toEqual(['diff', 'HEAD']);
  });

  it('maps git status codes onto review file statuses', () => {
    expect(parseGitFiles('A\tsrc/new.ts\nD\tsrc/old.ts\nR100\tsrc/from.ts\tsrc/to.ts', '1\t0\tsrc/new.ts\n')).toEqual([
      expect.objectContaining({ path: 'src/new.ts', status: 'added' }),
      expect.objectContaining({ path: 'src/old.ts', status: 'deleted' }),
      // A rename is reported by its destination path, which is the path the
      // reviewer has to read.
      expect.objectContaining({ path: 'src/to.ts', status: 'renamed' }),
    ]);
  });
});

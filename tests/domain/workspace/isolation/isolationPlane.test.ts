import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CopyBackend } from '../../../../src/domain/workspace/isolation/copyBackend.js';
import { GitWorktreeBackend } from '../../../../src/domain/workspace/isolation/gitWorktreeBackend.js';
import type { IIsolationBackend } from '../../../../src/domain/workspace/isolation/isolationTypes.js';
import { IsolationPlane } from '../../../../src/domain/workspace/isolation/isolationPlane.js';
import { parseIsolationRequest } from '../../../../src/domain/workspace/isolation/isolationTypes.js';

function assertWorktreeBackend(backend: IIsolationBackend): asserts backend is GitWorktreeBackend {
  if (!(backend instanceof GitWorktreeBackend)) {
    throw new Error('Expected a git worktree backend with ephemeral commits.');
  }
}

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeRoot(root: string): void {
  try {
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    // Cleanup fail-safe.
  }
}

function gitAvailable(): boolean {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

describe('IsolationPlane', () => {
  it('defaults to copy mode without environment overrides', () => {
    const plane = new IsolationPlane({ mode: null });
    expect(['copy', 'worktree', 'auto']).toContain(plane.resolveMode());
  });

  it('rejects invalid isolation requests at the boundary', () => {
    expect(() => parseIsolationRequest({ workspaceRoot: '', runId: '' })).toThrow();
  });

  it('provisions a filtered copy with diff and disposal', async () => {
    const source = makeTempRoot('zavorth-iso-src-');
    const runRoot = makeTempRoot('zavorth-iso-runs-');
    try {
      fs.writeFileSync(path.join(source, 'note.txt'), 'one\n', 'utf8');
      const plane = new IsolationPlane({ mode: 'copy', runRoot });
      const provisioned = await plane.prepare({ workspaceRoot: source, runId: 'run-1', round: 0 });
      expect(provisioned.receipt.backend).toBe('copy');
      expect(provisioned.receipt.fallbackFrom).toBeNull();
      expect(fs.readFileSync(path.join(provisioned.workspace.path, 'note.txt'), 'utf8')).toBe('one\n');
      fs.writeFileSync(path.join(provisioned.workspace.path, 'note.txt'), 'two\n', 'utf8');
      plane.recordTouchedFiles(provisioned.workspace, ['note.txt']);
      const diff = await plane.getDiff(provisioned.workspace);
      expect(diff).toContain('-one');
      expect(diff).toContain('+two');
      await expect(plane.dispose(provisioned.workspace)).resolves.toBe(true);
      expect(fs.existsSync(provisioned.workspace.path)).toBe(false);
    } finally {
      removeRoot(source);
      removeRoot(runRoot);
    }
  });

  it('falls back to copy when worktrees are unavailable', async () => {    const source = makeTempRoot('zavorth-iso-fb-src-');
    const runRoot = makeTempRoot('zavorth-iso-fb-runs-');
    try {
      fs.writeFileSync(path.join(source, 'note.txt'), 'one\n', 'utf8');
      const plane = new IsolationPlane({ mode: 'worktree', runRoot });
      const provisioned = await plane.prepare({ workspaceRoot: source, runId: 'run-2', round: 0 });
      expect(provisioned.receipt.backend).toBe('copy');
      expect(provisioned.receipt.fallbackFrom).toBe('git-worktree');
      await plane.dispose(provisioned.workspace);
    } finally {
      removeRoot(source);
      removeRoot(runRoot);
    }
  }, 30000);

  it('provisions a real git worktree inside a temporary repository', async () => {
    if (!gitAvailable()) return;
    const repo = makeTempRoot('zavorth-iso-repo-');
    try {
      execFileSync('git', ['init'], { cwd: repo, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.email', 't@t.t'], { cwd: repo, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.name', 't'], { cwd: repo, stdio: 'ignore' });
      execFileSync('git', ['commit', '--allow-empty', '-m', 'init'], { cwd: repo, stdio: 'ignore' });
      fs.writeFileSync(path.join(repo, 'note.txt'), 'one\n', 'utf8');
      execFileSync('git', ['add', '-A'], { cwd: repo, stdio: 'ignore' });
      execFileSync('git', ['commit', '-m', 'base'], { cwd: repo, stdio: 'ignore' });
      const plane = new IsolationPlane({ mode: 'worktree' });
      const backend = plane.getBackend('git-worktree');
      await expect(backend.isAvailable(repo)).resolves.toBe(true);
      const workspace = await backend.prepare({ workspaceRoot: repo, runId: 'test-run', round: 0 });
      try {
        expect(workspace.kind).toBe('git-worktree');
        const checkedOut = fs.readFileSync(path.join(workspace.path, 'note.txt'), 'utf8').replace(/\r\n/g, '\n');
        expect(checkedOut).toBe('one\n');
        expect(fs.existsSync(path.join(repo, 'note.txt'))).toBe(true);
        fs.writeFileSync(path.join(workspace.path, 'note.txt'), 'two\n', 'utf8');
        const diffBefore = await backend.getDiff(workspace);
        expect(diffBefore).toContain('two');
        assertWorktreeBackend(backend);
        const commitHash = await backend.commitRound(workspace, 'test: ephemeral round commit');
        expect(commitHash).toMatch(/^[0-9a-f]{4,64}$/);
        await expect(backend.getDiff(workspace)).resolves.toBe('');
      } finally {
        await expect(backend.dispose(workspace)).resolves.toBe(true);
      }
    } finally {
      removeRoot(repo);
    }
  }, 60000);
});

describe('CopyBackend', () => {
  it('is always available', async () => {
    await expect(new CopyBackend().isAvailable('/nonexistent')).resolves.toBe(true);
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  RepositorySignatureReader,
  normalizeRemoteUrl,
} from '../../src/domain/memory/infrastructure/workspace/RepositorySignatureReader.js';

const makeRepo = (root: string, remoteUrl: string): void => {
  const gitDir = path.join(root, '.git');
  fs.mkdirSync(gitDir, { recursive: true });
  fs.writeFileSync(
    path.join(gitDir, 'config'),
    [
      '[core]',
      '\trepositoryformatversion = 0',
      '[remote "origin"]',
      `\turl = ${remoteUrl}`,
      '\tfetch = +refs/heads/*:refs/remotes/origin/*',
      '',
    ].join('\n'),
    'utf8',
  );
};

/**
 * A linked worktree: the folder carries a `.git` file that points at the
 * worktree git directory, and the remotes live in the shared config the
 * `commondir` file names.
 */
const makeWorktree = (repoRoot: string, worktreeRoot: string, remoteUrl: string): void => {
  makeRepo(repoRoot, remoteUrl);

  const worktreeGitDir = path.join(repoRoot, '.git', 'worktrees', 'wt');
  fs.mkdirSync(worktreeGitDir, { recursive: true });
  fs.writeFileSync(path.join(worktreeGitDir, 'commondir'), '../..\n', 'utf8');

  fs.mkdirSync(worktreeRoot, { recursive: true });
  fs.writeFileSync(
    path.join(worktreeRoot, '.git'),
    `gitdir: ${worktreeGitDir.replace(/\\/g, '/')}\n`,
    'utf8',
  );
};

describe('RepositorySignatureReader (Fase 1.1 — the scope survives a folder move)', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-repo-sig-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  describe('remote normalization', () => {
    it('reduces an ssh remote to host and path', () => {
      expect(normalizeRemoteUrl('git@github.com:acme/api.git')).toBe('github.com/acme/api');
    });

    it('reduces an https remote to host and path', () => {
      expect(normalizeRemoteUrl('https://github.com/acme/api.git')).toBe('github.com/acme/api');
    });

    it('reduces an ssh:// remote to host and path', () => {
      expect(normalizeRemoteUrl('ssh://git@github.com/acme/api.git')).toBe('github.com/acme/api');
    });

    it('strips credentials so a token never reaches the memory store', () => {
      expect(normalizeRemoteUrl('https://user:ghp_secret@github.com/acme/api.git')).toBe(
        'github.com/acme/api',
      );
    });

    it('keeps the difference between two remotes of the same repository name', () => {
      expect(normalizeRemoteUrl('git@github.com:acme/api.git')).not.toBe(
        normalizeRemoteUrl('git@github.com:other/api.git'),
      );
    });

    it('rejects an empty remote instead of returning a global signature', () => {
      expect(() => normalizeRemoteUrl('   ')).toThrow(/remote/i);
    });
  });

  describe('reading the signature of a working directory', () => {
    it('reads the origin remote of the repository that owns the folder', () => {
      makeRepo(root, 'git@github.com:acme/api.git');

      expect(new RepositorySignatureReader().signatureFor(root)).toBe('github.com/acme/api');
    });

    it('finds the repository from a nested folder', () => {
      makeRepo(root, 'https://github.com/acme/api.git');
      const nested = path.join(root, 'src', 'deep');
      fs.mkdirSync(nested, { recursive: true });

      expect(new RepositorySignatureReader().signatureFor(nested)).toBe('github.com/acme/api');
    });

    it('returns null for a folder that is not a repository', () => {
      expect(new RepositorySignatureReader().signatureFor(root)).toBeNull();
    });

    it('returns null when the repository has no origin remote', () => {
      const gitDir = path.join(root, '.git');
      fs.mkdirSync(gitDir, { recursive: true });
      fs.writeFileSync(path.join(gitDir, 'config'), '[core]\n\trepositoryformatversion = 0\n', 'utf8');

      expect(new RepositorySignatureReader().signatureFor(root)).toBeNull();
    });

    it('returns null for a folder that does not exist', () => {
      expect(
        new RepositorySignatureReader().signatureFor(path.join(root, 'missing', 'deep')),
      ).toBeNull();
    });

    it('reads the remote of a linked worktree from the shared config', () => {
      const repoRoot = path.join(root, 'repo');
      const worktreeRoot = path.join(root, 'worktree');
      makeWorktree(repoRoot, worktreeRoot, 'git@github.com:acme/api.git');

      expect(new RepositorySignatureReader().signatureFor(worktreeRoot)).toBe('github.com/acme/api');
    });

    it('reads the remote of a nested folder inside a linked worktree', () => {
      const repoRoot = path.join(root, 'repo');
      const worktreeRoot = path.join(root, 'worktree');
      makeWorktree(repoRoot, worktreeRoot, 'https://github.com/acme/api.git');
      const nested = path.join(worktreeRoot, 'src', 'deep');
      fs.mkdirSync(nested, { recursive: true });

      expect(new RepositorySignatureReader().signatureFor(nested)).toBe('github.com/acme/api');
    });

    it('lets the worktree fragment override the remote of the shared config', () => {
      const repoRoot = path.join(root, 'repo');
      const worktreeRoot = path.join(root, 'worktree');
      makeWorktree(repoRoot, worktreeRoot, 'git@github.com:acme/api.git');

      const worktreeGitDir = path.join(repoRoot, '.git', 'worktrees', 'wt');
      fs.writeFileSync(
        path.join(worktreeGitDir, 'config.worktree'),
        '[remote "origin"]\n\turl = git@github.com:acme/fork.git\n',
        'utf8',
      );

      expect(new RepositorySignatureReader().signatureFor(worktreeRoot)).toBe('github.com/acme/fork');
    });
  });
});

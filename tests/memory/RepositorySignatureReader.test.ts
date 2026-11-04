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
  });
});

/**
 * Repository signature — the identity of a repository that survives a move.
 *
 * A folder can be renamed, moved to another disk, or cloned somewhere else.
 * What stays the same is the remote it points to. The signature of that remote
 * is what anchors the scope of a repository, so a move does not orphan the
 * memory that was written there.
 *
 * The reader never runs a subprocess: it parses `.git/config`, which is a
 * stable, documented format, and it never returns credentials — a token typed
 * into a remote URL must not reach the memory store or a prompt.
 */

import fs from 'node:fs';
import path from 'node:path';

export class RepositorySignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RepositorySignatureError';
  }
}

/**
 * Normalizes a git remote into a stable `host/path` signature.
 * Credentials, schemes, ports, trailing slashes and the `.git` suffix are
 * removed, so the same repository always yields the same signature.
 */
export const normalizeRemoteUrl = (remoteUrl: string): string => {
  const trimmed = String(remoteUrl ?? '').trim();
  if (!trimmed) {
    throw new RepositorySignatureError('git remote url must not be empty');
  }

  let working = trimmed;

  // scp-like syntax: git@github.com:acme/api.git
  const scpMatch = /^([^@/]+@)?([^:/]+):(.+)$/.exec(working);
  if (scpMatch && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(working)) {
    working = `ssh://${scpMatch[2]}/${scpMatch[3]}`;
  }

  working = working.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  // Strip credentials (user:password@) before anything else touches the URL.
  working = working.replace(/^[^/@]*@/, '');
  // Strip the port.
  working = working.replace(/^[^/]*:\d+\//, '');
  working = working.replace(/\.git$/i, '');
  working = working.replace(/\/+$/, '');

  const segments = working.split('/').filter((segment) => segment.length > 0);
  if (segments.length < 2) {
    throw new RepositorySignatureError(`git remote url does not identify a repository: ${trimmed}`);
  }

  return segments.join('/');
};

export class RepositorySignatureReader {
  /**
   * The signature of the repository that owns `cwd`, or null when the folder
   * is not inside a repository (or the repository has no origin remote).
   */
  public signatureFor(cwd: string): string | null {
    const gitConfigPath = this.findGitConfig(cwd);
    if (!gitConfigPath) {
      return null;
    }

    let config: string;
    try {
      config = fs.readFileSync(gitConfigPath, 'utf8');
    } catch {
      return null;
    }

    const remoteUrl = this.originRemoteUrl(config);
    if (!remoteUrl) {
      return null;
    }

    try {
      return normalizeRemoteUrl(remoteUrl);
    } catch {
      return null;
    }
  }

  /**
   * Walks up from the folder looking for the repository config. A `.git`
   * directory holds it directly; a `.git` file (worktree, submodule) points
   * at the real git directory.
   */
  private findGitConfig(cwd: string): string | null {
    let current = path.resolve(String(cwd ?? '').trim() || process.cwd());

    for (let depth = 0; depth < 64; depth += 1) {
      const dotGit = path.join(current, '.git');

      if (fs.existsSync(dotGit)) {
        const stats = fs.statSync(dotGit);
        if (stats.isDirectory()) {
          const configPath = path.join(dotGit, 'config');
          return fs.existsSync(configPath) ? configPath : null;
        }
        if (stats.isFile()) {
          return this.resolveGitDirFromFile(dotGit);
        }
      }

      const parent = path.dirname(current);
      if (parent === current) {
        break;
      }
      current = parent;
    }

    return null;
  }

  /** Reads a `.git` file (`gitdir: <path>`) and returns its config path. */
  private resolveGitDirFromFile(dotGitFile: string): string | null {
    try {
      const contents = fs.readFileSync(dotGitFile, 'utf8');
      const match = /^gitdir:\s*(.+)$/m.exec(contents);
      if (!match) {
        return null;
      }
      const gitDir = path.resolve(path.dirname(dotGitFile), match[1].trim());
      const configPath = path.join(gitDir, 'config');
      return fs.existsSync(configPath) ? configPath : null;
    } catch {
      return null;
    }
  }

  /** The url of the `origin` remote, as written in a git config. */
  private originRemoteUrl(config: string): string | null {
    let inOriginSection = false;

    for (const rawLine of config.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) {
        continue;
      }

      if (line.startsWith('[')) {
        inOriginSection = /^\[remote\s+"origin"\]$/i.test(line);
        continue;
      }

      if (!inOriginSection) {
        continue;
      }

      const separator = line.indexOf('=');
      if (separator < 0) {
        continue;
      }
      const key = line.slice(0, separator).trim().toLowerCase();
      if (key === 'url') {
        const value = line.slice(separator + 1).trim();
        if (value) {
          return value;
        }
      }
    }

    return null;
  }
}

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

/**
 * True when the value is absolute in a path style this host cannot evaluate.
 * A Windows drive or UNC path on a POSIX host is the case that matters: the
 * host resolver would anchor it under the current directory instead.
 */
const isForeignAbsolutePath = (value: string): boolean =>
  process.platform !== 'win32'
  && (/^[a-zA-Z]:[\\/]/.test(value) || /^\\\\[^\\]/.test(value));

export class RepositorySignatureReader {
  /**
   * The signature of the repository that owns `cwd`, or null when the folder
   * is not inside a repository (or the repository has no origin remote).
   */
  public signatureFor(cwd: string): string | null {
    const rawCwd = String(cwd ?? '').trim();
    // A path written for another host cannot be walked on this one: resolving
    // it against the process cwd would fabricate a location inside the
    // checkout and let the reader answer with the caller's own repository.
    if (isForeignAbsolutePath(rawCwd)) {
      return null;
    }

    const configPaths = this.findGitConfigs(rawCwd);
    if (configPaths.length === 0) {
      return null;
    }

    const remoteUrl = this.originRemoteUrl(configPaths);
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
   * Walks up from the folder looking for the repository config.
   *
   * A `.git` directory holds it directly. A `.git` file (linked worktree,
   * submodule) points at a git directory that keeps only the worktree-specific
   * fragment; the shared config — the one that holds the remotes — lives in the
   * common git directory, which the `commondir` file names.
   */
  private findGitConfigs(cwd: string): string[] {
    let current = path.resolve(String(cwd ?? '').trim() || process.cwd());

    for (let depth = 0; depth < 64; depth += 1) {
      const dotGit = path.join(current, '.git');

      if (fs.existsSync(dotGit)) {
        const stats = fs.statSync(dotGit);
        if (stats.isDirectory()) {
          return this.configPathsOf(path.join(dotGit, 'config'), path.join(dotGit, 'config.worktree'));
        }
        if (stats.isFile()) {
          const gitDir = this.resolveGitDirFromFile(dotGit);
          if (!gitDir) {
            return [];
          }
          const commonDir = this.resolveCommonGitDir(gitDir);
          return this.configPathsOf(path.join(commonDir, 'config'), path.join(gitDir, 'config.worktree'));
        }
      }

      const parent = path.dirname(current);
      if (parent === current) {
        break;
      }
      current = parent;
    }

    return [];
  }

  /**
   * The config files that describe the repository, in increasing precedence:
   * the shared config first, the worktree fragment last (it overrides).
   */
  private configPathsOf(sharedConfig: string, worktreeConfig: string): string[] {
    return [sharedConfig, worktreeConfig].filter((candidate) => fs.existsSync(candidate));
  }

  /** Reads a `.git` file (`gitdir: <path>`) and returns the git directory. */
  private resolveGitDirFromFile(dotGitFile: string): string | null {
    try {
      const contents = fs.readFileSync(dotGitFile, 'utf8');
      const match = /^gitdir:\s*(.+)$/m.exec(contents);
      if (!match) {
        return null;
      }
      return path.resolve(path.dirname(dotGitFile), match[1].trim());
    } catch {
      return null;
    }
  }

  /**
   * The shared git directory of a linked worktree. The `commondir` file holds
   * the path (relative to the worktree git directory) of the directory that
   * carries the repository-wide state, remotes included.
   */
  private resolveCommonGitDir(gitDir: string): string {
    try {
      const contents = fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8');
      const target = contents.trim();
      if (!target) {
        return gitDir;
      }
      return path.resolve(gitDir, target);
    } catch {
      return gitDir;
    }
  }

  /**
   * The url of the `origin` remote, as written in the git configs. The last
   * value wins, the way git resolves a repeated key.
   */
  private originRemoteUrl(configPaths: string[]): string | null {
    let remoteUrl: string | null = null;

    for (const configPath of configPaths) {
      let config: string;
      try {
        config = fs.readFileSync(configPath, 'utf8');
      } catch {
        continue;
      }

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
            remoteUrl = value;
          }
        }
      }
    }

    return remoteUrl;
  }
}

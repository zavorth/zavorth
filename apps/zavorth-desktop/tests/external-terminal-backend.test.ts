// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  buildPathExtCandidates,
  findOnPath,
  looksLikeDesktopAppBinary,
  resolveZavorthBackend,
  sanitizeWorkspaceCwd,
  zavorthCliCandidatePath,
} from '../electron/bridge/ExternalTerminalBackend.js';

const HOME = 'C:\\home\\.zavorth';

describe('findOnPath', () => {
  it('tries PATHEXT extensions before the bare name on Windows', () => {
    const extensions = buildPathExtCandidates('.EXE;.CMD', true);
    expect(extensions).toEqual(['.EXE', '.CMD', '']);
    expect(buildPathExtCandidates(undefined, false)).toEqual(['']);
  });

  it('prefers zavorth.exe over an extensionless shim', () => {
    const existing = new Set(['c:\\bin\\zavorth', 'c:\\bin\\zavorth.exe', 'c:\\bin\\node.exe']);
    const found = findOnPath('zavorth', {
      env: { PATH: 'C:\\bin', PATHEXT: '.EXE;.CMD' },
      platform: 'win32',
      // Windows filesystems are case-insensitive; the fake mirrors that.
      fileExists: (candidate) => existing.has(candidate.toLowerCase()),
    });
    expect(found?.toLowerCase()).toBe('c:\\bin\\zavorth.exe');
  });

  it('returns absolute paths only when they exist', () => {
    expect(findOnPath('C:\\x\\zavorth.exe', { fileExists: () => true })).toBe('C:\\x\\zavorth.exe');
    expect(findOnPath('C:\\x\\zavorth.exe', { fileExists: () => false })).toBeNull();
    expect(findOnPath('', { fileExists: () => true })).toBeNull();
  });
});

describe('looksLikeDesktopAppBinary', () => {
  it('excludes our own binary and loose Electron app binaries', () => {
    expect(looksLikeDesktopAppBinary('C:\\app\\Zavorth.exe', { execPath: 'C:\\app\\Zavorth.exe' })).toBe(true);
    expect(
      looksLikeDesktopAppBinary('C:\\other\\electron.exe', {
        execPath: 'C:\\app\\Zavorth.exe',
        directoryExists: (candidate) => candidate.endsWith('resources\\app'),
      }),
    ).toBe(true);
    expect(
      looksLikeDesktopAppBinary('C:\\cli\\zavorth.exe', {
        execPath: 'C:\\app\\Zavorth.exe',
        directoryExists: () => false,
        fileExists: () => false,
      }),
    ).toBe(false);
  });
});

describe('resolveZavorthBackend ladder', () => {
  const args = ['--tui', '--resume', 's1'];

  it('prefers the env override source root (node entry + preload when present)', () => {
    const existing = new Set([
      'c:\\override\\src\\host.ts',
      'c:\\override\\package.json',
      'c:\\override\\dist\\index.js',
      'c:\\override\\scripts\\register-zavorth-paths.cjs',
      'c:\\node\\node.exe',
    ]);
    const backend = resolveZavorthBackend(args, {
      zavorthHome: HOME,
      env: { ZAVORTH_DESKTOP_BACKEND_ROOT: 'C:\\override', PATH: 'C:\\node', PATHEXT: '.EXE' },
      platform: 'win32',
      execPath: 'C:\\app\\electron.exe',
      fileExists: (candidate) => existing.has(candidate.toLowerCase()),
      directoryExists: (candidate) => candidate.toLowerCase() === 'c:\\override',
    });
    expect(backend?.kind).toBe('node');
    expect(backend?.command.toLowerCase()).toBe('c:\\node\\node.exe');
    expect(backend?.args).toContain('C:\\override\\scripts\\register-zavorth-paths.cjs');
    expect(backend?.args).toContain('C:\\override\\dist\\index.js');
    expect(backend?.args.slice(-3)).toEqual(['--tui', '--resume', 's1']);
    expect(backend?.env.ZAVORTH_HOME).toBe(HOME);
  });

  it('falls to the source checkout, then the canonical install', () => {
    const sourceFiles = new Set([
      'C:\\repo\\package.json',
      'C:\\repo\\src\\host.ts',
      'C:\\repo\\bin\\zavorth.js',
    ]);
    const fromSource = resolveZavorthBackend(args, {
      zavorthHome: HOME,
      sourceRepoRoot: 'C:\\repo',
      env: { PATH: '' },
      platform: 'win32',
      execPath: 'C:\\app\\electron.exe',
      fileExists: (candidate) => sourceFiles.has(candidate),
      directoryExists: (candidate) => candidate === 'C:\\repo',
    });
    expect(fromSource?.kind).toBe('node');
    expect(fromSource?.args).toContain('C:\\repo\\bin\\zavorth.js');

    const activeFiles = new Set([
      'C:\\home\\.zavorth\\agent\\package.json',
      'C:\\home\\.zavorth\\agent\\dist\\index.js',
    ]);
    const fromActive = resolveZavorthBackend(args, {
      zavorthHome: HOME,
      sourceRepoRoot: null,
      env: { PATH: '' },
      platform: 'win32',
      execPath: 'C:\\app\\electron.exe',
      fileExists: (candidate) => activeFiles.has(candidate),
      directoryExists: (candidate) => candidate.endsWith('agent'),
    });
    expect(fromActive?.root).toContain('agent');
  });

  it('falls to a PATH CLI (not the desktop binary), then the venv CLI', () => {
    const pathFiles = new Set(['c:\\bin\\zavorth.exe']);
    const fromPath = resolveZavorthBackend(args, {
      zavorthHome: HOME,
      env: { PATH: 'C:\\bin', PATHEXT: '.EXE' },
      platform: 'win32',
      execPath: 'C:\\app\\electron.exe',
      fileExists: (candidate) => pathFiles.has(candidate.toLowerCase()),
      directoryExists: () => false,
    });
    expect(fromPath?.kind).toBe('cli');
    expect(fromPath?.command.toLowerCase()).toBe('c:\\bin\\zavorth.exe');
    expect(fromPath?.env).toEqual({});

    const venvPath = zavorthCliCandidatePath(HOME, {}, 'win32');
    const fromVenv = resolveZavorthBackend(args, {
      zavorthHome: HOME,
      env: { PATH: '' },
      platform: 'win32',
      execPath: 'C:\\app\\electron.exe',
      fileExists: (candidate) => candidate === venvPath,
      directoryExists: () => false,
    });
    expect(fromVenv?.command).toBe(venvPath);
  });

  it('returns null when nothing is reachable', () => {
    expect(
      resolveZavorthBackend(args, {
        zavorthHome: HOME,
        env: { PATH: '' },
        platform: 'win32',
        execPath: 'C:\\app\\electron.exe',
        fileExists: () => false,
        directoryExists: () => false,
      }),
    ).toBeNull();
  });
});

describe('sanitizeWorkspaceCwd', () => {
  it('keeps an existing directory, otherwise falls back home', () => {
    expect(sanitizeWorkspaceCwd('C:\\work', { homeDir: 'C:\\home', directoryExists: () => true })).toBe('C:\\work');
    expect(sanitizeWorkspaceCwd('C:\\missing', { homeDir: 'C:\\home', directoryExists: () => false })).toBe('C:\\home');
    expect(sanitizeWorkspaceCwd(undefined, { homeDir: 'C:\\home' })).toBe('C:\\home');
  });
});

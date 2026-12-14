/**
 * Zavorth backend resolution for the external-terminal launch.
 *
 * The external terminal needs the same answer the local backend spawn
 * uses — which command runs Zavorth here, with what environment — except
 * the arguments are the TUI resume ones. One ladder, in precedence order:
 *
 *  1. `ZAVORTH_DESKTOP_BACKEND_ROOT` override (source root → node entry).
 *  2. The source checkout in development (node entry).
 *  3. The canonical install `<ZAVORTH_HOME>/agent` (node entry).
 *  4. An existing `zavorth` CLI on PATH (never the desktop app binary).
 *  5. The venv CLI under the Zavorth home.
 *
 * Nothing found returns null; the caller answers honestly instead of
 * inventing a command. Bootstrap/install steps are deliberately absent:
 * the desktop new has no first-run installer runner to offer here.
 */

import fs from 'node:fs';
import path from 'node:path';

import { isZavorthSourceRoot } from '../runtime-root.js';

export interface ExternalTerminalBackendDeps {
  readonly env?: Record<string, string | undefined>;
  readonly platform?: NodeJS.Platform;
  readonly execPath?: string;
  readonly fileExists?: (candidate: string) => boolean;
  readonly directoryExists?: (candidate: string) => boolean;
  readonly pathEnv?: string;
  readonly pathext?: string;
  /** Development source checkout root; null when packaged/unknown. */
  readonly sourceRepoRoot?: string | null;
  readonly zavorthHome: string;
}

export interface ResolvedZavorthBackend {
  readonly kind: 'node' | 'cli';
  readonly label: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly root?: string;
}

function defaultFileExists(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function defaultDirectoryExists(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}

/** Windows PATHEXT candidates first (a real `.exe`/`.cmd` must not be
 *  shadowed by an extensionless shim), bare name last. */
export function buildPathExtCandidates(pathext: string | undefined, isWindows: boolean): string[] {
  if (!isWindows) {
    return [''];
  }

  const extensions = (pathext || '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean);

  return [...extensions, ''];
}

/** Resolve a command name via PATH (PATHEXT-aware on Windows), or null. */
export function findOnPath(
  command: string,
  deps: {
    readonly env?: Record<string, string | undefined>;
    readonly platform?: NodeJS.Platform;
    readonly pathext?: string;
    readonly fileExists?: (candidate: string) => boolean;
  } = {},
): string | null {
  if (!command) {
    return null;
  }

  const platform = deps.platform ?? process.platform;
  const isWindows = platform === 'win32';
  const fileExists = deps.fileExists ?? defaultFileExists;

  if (path.isAbsolute(command) || command.includes(path.sep) || (isWindows && command.includes('/'))) {
    return fileExists(command) ? command : null;
  }

  const pathEnv = deps.env?.PATH ?? process.env.PATH ?? '';
  const extensions = buildPathExtCandidates(deps.pathext ?? deps.env?.PATHEXT ?? process.env.PATHEXT, isWindows);

  for (const entry of pathEnv.split(path.delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const candidate = path.join(entry, `${command}${extension}`);

      if (fileExists(candidate)) {
        return candidate;
      }
    }
  }

  return null;
}

function normalizeForCompare(candidate: string): string {
  let resolved = path.resolve(candidate);

  try {
    resolved = fs.realpathSync.native ? fs.realpathSync.native(resolved) : fs.realpathSync(resolved);
  } catch {
    void 0;
  }

  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * True when a PATH hit is actually an Electron desktop binary (ourselves
 * or a sibling Electron app), which must never be launched as the CLI.
 */
export function looksLikeDesktopAppBinary(
  commandPath: string,
  deps: {
    readonly execPath?: string;
    readonly fileExists?: (candidate: string) => boolean;
    readonly directoryExists?: (candidate: string) => boolean;
  } = {},
): boolean {
  if (!commandPath) {
    return false;
  }

  const execPath = deps.execPath ?? process.execPath;
  if (normalizeForCompare(commandPath) === normalizeForCompare(execPath)) {
    return true;
  }

  const fileExists = deps.fileExists ?? defaultFileExists;
  const directoryExists = deps.directoryExists ?? defaultDirectoryExists;
  const resourcesDir = path.join(path.dirname(path.resolve(commandPath)), 'resources');

  return (
    fileExists(path.join(resourcesDir, 'app.asar')) ||
    directoryExists(path.join(resourcesDir, 'app.asar.unpacked')) ||
    // Loose packaged layout (resources/app directory, no asar).
    directoryExists(path.join(resourcesDir, 'app'))
  );
}

/** The venv CLI candidate path (env override wins); existence is the caller's check. */
export function zavorthCliCandidatePath(
  zavorthHome: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  const fromEnv = env.ZAVORTH_CLI_PATH?.trim();
  if (fromEnv) {
    return fromEnv;
  }

  return platform === 'win32'
    ? path.join(zavorthHome, 'venv', 'Scripts', 'zavorth.exe')
    : path.join(zavorthHome, 'venv', 'bin', 'zavorth');
}

function createNodeBackend(
  root: string,
  label: string,
  backendArgs: readonly string[],
  deps: Required<Pick<ExternalTerminalBackendDeps, 'fileExists' | 'platform' | 'execPath' | 'env'>> & {
    readonly zavorthHome: string;
  },
): ResolvedZavorthBackend {
  const nodeExecutable = findOnPath('node', deps) || deps.execPath;
  const isElectronNode = nodeExecutable === deps.execPath;

  let entryScript = path.join(root, 'dist', 'src', 'index.js');
  if (!deps.fileExists(entryScript)) {
    entryScript = path.join(root, 'dist', 'index.js');
  }
  if (!deps.fileExists(entryScript)) {
    entryScript = path.join(root, 'bin', 'zavorth.js');
  }
  if (!deps.fileExists(entryScript)) {
    entryScript = path.join(root, 'src', 'index.ts');
  }

  const nodeArgs: string[] = [];
  const pathPreloadScript = path.join(root, 'scripts', 'register-zavorth-paths.cjs');
  if (deps.fileExists(pathPreloadScript)) {
    nodeArgs.push('-r', pathPreloadScript);
  }
  nodeArgs.push(entryScript, ...backendArgs);

  return {
    kind: 'node',
    label,
    command: nodeExecutable,
    args: nodeArgs,
    env: {
      ZAVORTH_HOME: deps.zavorthHome,
      PORT: '0',
      ZAVORTH_WEB_PORT: '0',
      ZAVORTH_WEB_HOST: '127.0.0.1',
      ...(isElectronNode ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
    },
    root,
  };
}

/**
 * Resolve the Zavorth backend that can run `backendArgs` (the TUI resume
 * args), or null when no install of Zavorth is reachable from this desktop.
 */
export function resolveZavorthBackend(
  backendArgs: readonly string[],
  deps: ExternalTerminalBackendDeps,
): ResolvedZavorthBackend | null {
  const env = deps.env ?? process.env;
  const platform = deps.platform ?? process.platform;
  const execPath = deps.execPath ?? process.execPath;
  const fileExists = deps.fileExists ?? defaultFileExists;
  const directoryExists = deps.directoryExists ?? defaultDirectoryExists;
  const nodeDeps = { fileExists, platform, execPath, env, zavorthHome: deps.zavorthHome };
  const rootDeps = { fileExists, directoryExists };

  const overrideRaw = env.ZAVORTH_DESKTOP_BACKEND_ROOT?.trim();
  if (overrideRaw) {
    const overrideRoot = path.resolve(overrideRaw);
    if (isZavorthSourceRoot(overrideRoot, rootDeps)) {
      return createNodeBackend(overrideRoot, `Zavorth source at ${overrideRoot}`, backendArgs, nodeDeps);
    }
  }

  const sourceRoot = deps.sourceRepoRoot?.trim();
  if (sourceRoot && isZavorthSourceRoot(sourceRoot, rootDeps)) {
    return createNodeBackend(sourceRoot, `Zavorth source at ${sourceRoot}`, backendArgs, nodeDeps);
  }

  const activeRoot = path.join(deps.zavorthHome, 'agent');
  if (isZavorthSourceRoot(activeRoot, rootDeps)) {
    return createNodeBackend(activeRoot, `Zavorth at ${activeRoot}`, backendArgs, nodeDeps);
  }

  const existingCli = findOnPath('zavorth', { env, platform, fileExists });
  if (existingCli && !looksLikeDesktopAppBinary(existingCli, { execPath, fileExists, directoryExists })) {
    return {
      kind: 'cli',
      label: `existing Zavorth CLI at ${existingCli}`,
      command: existingCli,
      args: backendArgs,
      env: {},
    };
  }

  const venvCli = zavorthCliCandidatePath(deps.zavorthHome, env, platform);
  if (fileExists(venvCli)) {
    return {
      kind: 'cli',
      label: `Zavorth CLI at ${venvCli}`,
      command: venvCli,
      args: backendArgs,
      env: {},
    };
  }

  return null;
}

/** A usable working directory for the launched terminal: the requested
 *  existing directory, else the user's home. */
export function sanitizeWorkspaceCwd(
  cwd: unknown,
  deps: {
    readonly homeDir: string;
    readonly directoryExists?: (candidate: string) => boolean;
  },
): string {
  const trimmed = typeof cwd === 'string' ? cwd.trim() : '';
  const directoryExists = deps.directoryExists ?? defaultDirectoryExists;

  if (trimmed) {
    try {
      const resolved = path.resolve(trimmed);
      if (directoryExists(resolved)) {
        return resolved;
      }
    } catch {
      void 0;
    }
  }

  return deps.homeDir;
}

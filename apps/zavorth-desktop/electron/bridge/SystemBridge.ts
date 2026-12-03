import {
  ipcMain,
  BrowserWindow,
  dialog,
  shell,
  app,
  Notification,
  desktopCapturer,
  systemPreferences,
  globalShortcut,
} from 'electron';
import { exec, execFile } from 'child_process';
import crypto from 'node:crypto';
import fs from 'fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'node:url';
import {
  IPC_CHANNELS,
  CRON_IPC_CHANNELS,
  type SystemArchitecture,
  type SystemInfo,
  type SystemPlatform,
  type DevServerCandidate,
  type DevServerListPayload,
  type TitleBarOverlayPayload,
  type WindowMaterial,
  type DesktopNotificationPayload,
  type WindowActiveTasksPayload,
  type ProjectRecord,
  type OpenDirectoryResult,
  type OpenDirectoryRequest,
  type RuntimeStateSnapshotPayload,
  type SetModelPayload,
  type SetEffortPayload,
  type SetWorkspacePayload,
  type SetPermissionPayload,
  type TerminalExecutePayload,
  type TerminalExecuteResult,
  type TerminalStartPayload,
  type TerminalStartResult,
  type TerminalWritePayload,
  type TerminalResizePayload,
  type TerminalClosePayload,
  type GatewayPromptDispatchPayload,
  type GatewaySessionCreatePayload,
  type GatewaySessionSummary,
  type GatewayStatusPayload,
  type WorkspaceReadTreePayload,
  type WorkspaceReadFilePayload,
  type ReadFileResult,
  type WorkspaceWriteFilePayload,
  type WriteFileResult,
  type WorkspaceSearchContentPayload,
  type WorkspaceSearchMatch,
  type FileTreeNode,
  type WorkspaceGetDiffPayload,
  type WorkspaceGetDiffResult,
  type WorkspaceDiffItem,
  type WorkspaceDiffHunk,
  type WorkspaceGitOpPayload,
  type WorkspaceGitOpResult,
  type WorkspaceGitBranchInfo,
  type WorkspaceGitWorktreeInfo,
  type WorkspaceGitCommit,
  type WorkspaceGitCommitDetail,
  type WorkspaceGitBlameLine,
  type StudioRollbackPayload,
  type StudioRollbackResult,
  type CronJob,
  type CronJobCreatePayload,
  type CronJobUpdates,
  type CronDeliveryTarget,
  type CronBudgetOverview,
  type MarketplaceItemPayload,
  type MarketplaceTogglePayload,
  type MarketplaceAddCustomPayload,
  type MarketplaceOperationResult,
  type MarketplaceToolPermissionPayload,
  type MarketplaceToolPermissionsMap,
  type HarnessProviderSummary,
  type HarnessProviderSavePayload,
  type HarnessProviderTestResult,
  type ComputerUseHostStatus,
  type TerminalBackendHostInfo,
  type TerminalBackendsHostResponse,
  type PoolLimitsConfig,
  type ProfileBackendPoolStatus,
  type ScreenshotHostStatus,
  type ScreenCaptureResult,
  type QuickEntryHostStatus,
  type UninstallHostSummary,
  type ManagedUpdateHostStatus,
  type PluginRepoProbeResult,
  type ExecutionIsolationMode,
  type HostRuntimePreferences,
} from './IpcContracts.js';
import { registerTerminalPtyBridge } from './TerminalPtyBridge.js';
import {
  POOL_LIMITS_DEFAULTS,
  clampPoolLimits,
  createBackendPoolManager,
  readPoolKeepaliveFreshMsFromEnv,
  stopManagedPoolProcess,
  waitForManagedPoolProcessExit,
  type BackendPoolManager,
  type ManagedPoolProcess,
} from './BackendPoolManager.js';
import { registerSystemFileBridge } from './SystemFileBridge.js';
import { registerMcpOAuthCallbackHandlers } from './McpOAuthCallbackBridge.js';
import { registerProviderRadarHandlers } from './ProviderRadarBridge.js';
import { registerSystemNotificationBridge } from './SystemNotificationBridge.js';
import {
  applyQuickEntryShortcutUpdate,
  getQuickEntryShortcutStatus,
  type QuickEntryShortcutPort,
} from './QuickEntryShortcut.js';
import {
  initializeGatewayIpcBridge,
  getActiveGatewayConnection,
  getGatewayClient,
  getGatewayConnectionMetadata,
} from './gateway/GatewayIpcBridge.js';
import { resolveGatewayConnectionProfile, gatewayHttpBaseUrl } from './gateway/ConnectionProfile.js';
import { usesWindowControlsOverlay } from './WindowChrome.js';

export const ZAVORTH_CONFIG_DIR = path.join(os.homedir(), '.zavorth');
export const PROJECTS_FILE = path.join(ZAVORTH_CONFIG_DIR, 'desktop-projects.json');

const MAX_WRITE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_SEARCH_FILE_BYTES = 512 * 1024;
const MAX_SEARCH_MATCHES = 150;
const MAX_SEARCH_PREVIEW_CHARS = 240;
const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BUFFER_BYTES = 8 * 1024 * 1024;
const GIT_COMMIT_LOG_FORMAT = '%H%x1f%h%x1f%P%x1f%s%x1f%an%x1f%ar%x1f%D%x1e';
const DEFAULT_DEVSERVER_TIMEOUT_MS = 250;
const MAX_DEVSERVER_PORTS = 32;
const DEFAULT_DEVSERVER_PORTS: readonly number[] = [
  3000, 3001, 4173, 4321, 5173, 5174, 5175, 8000, 8080, 8081, 8888, 9000,
];

const SAFE_ENV_SUFFIXES = new Set(['dist', 'example', 'sample', 'template']);
const SENSITIVE_EXTENSIONS = new Set(['.kdbx', '.p12', '.pem', '.pfx']);
const PRIVATE_KEY_RE = /^id_(rsa|dsa|ecdsa|ed25519)(?:\..+)?$/;

const HARDENED_GIT_CONFIG_ARGS: readonly string[] = [
  '-c',
  `core.hooksPath=${os.devNull}`,
  '-c',
  'core.fsmonitor=false',
  '-c',
  'filter.lfs.smudge=',
  '-c',
  'filter.lfs.clean=',
  '-c',
  'filter.lfs.process=',
  '-c',
  'filter.lfs.required=false',
  '-c',
  'protocol.file.allow=never',
];

const NODE_PTY_PACKAGE = 'node-pty';

function resolveNodeRequire(workspaceRoot: string): NodeRequire {
  const anchor =
    typeof __filename === 'string'
      ? __filename
      : pathToFileURL(path.join(path.resolve(workspaceRoot), 'package.json')).href;
  return createRequire(anchor);
}

export interface NodePtyDisposable {
  dispose(): void;
}

export interface NodePtyInstance {
  readonly pid: number;
  onData(listener: (data: string) => void): NodePtyDisposable;
  onExit(listener: (event: { exitCode: number; signal?: number }) => void): NodePtyDisposable;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(signal?: string): void;
}

export interface NodePtyModule {
  spawn(
    file: string,
    args: string[] | string,
    options: {
      name?: string;
      cols?: number;
      rows?: number;
      cwd?: string;
      env?: Record<string, string>;
    },
  ): NodePtyInstance;
}

export interface SystemBridgeOptions {
  readonly onActivateQuickEntry?: () => void;
  readonly loadPty?: () => NodePtyModule | null;
  readonly probePort?: (port: number, timeoutMs: number) => Promise<boolean>;
  readonly gitBin?: string;
}

interface ActiveTerminalSession {
  readonly id: string;
  readonly senderId: number;
  readonly shell: string;
  readonly cwd: string;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
}

export function findZavorthProjectRoot(startPath: string = process.cwd()): string {
  let current = path.resolve(startPath);
  for (let i = 0; i < 6; i++) {
    const candidateBus = path.join(current, 'data', 'runtime', 'zavorth-runtime-state-bus.json');
    if (fs.existsSync(candidateBus)) {
      return current;
    }
    const candidatePkg = path.join(current, 'package.json');
    if (fs.existsSync(candidatePkg)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(candidatePkg, 'utf-8')) as { name?: unknown };
        if (pkg.name === 'zavorth') {
          return current;
        }
      } catch (error: unknown) {
        console.warn('[SystemBridge] Skipping unreadable package.json while locating root:', error);
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(startPath);
}

function ensureConfigDir(): void {
  if (!fs.existsSync(ZAVORTH_CONFIG_DIR)) {
    fs.mkdirSync(ZAVORTH_CONFIG_DIR, { recursive: true });
  }
}

function loadSavedProjects(defaultWorkspaceRoot: string): ProjectRecord[] {
  ensureConfigDir();
  try {
    if (fs.existsSync(PROJECTS_FILE)) {
      const content = fs.readFileSync(PROJECTS_FILE, 'utf-8');
      const parsed = JSON.parse(content) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as ProjectRecord[];
      }
    }
  } catch (err: unknown) {
    console.error('Failed to read desktop projects:', err);
  }

  const initial: ProjectRecord[] = [
    {
      id: 'dev-workspace',
      name: 'DEV WORKSPACE',
      path: path.resolve(defaultWorkspaceRoot),
      createdAt: Date.now() - 86400000 * 30,
    },
    {
      id: 'quantbrasil',
      name: 'QuantBrasil Redesign',
      path: path.join(defaultWorkspaceRoot, 'Projetos', 'QuantBrasil'),
      createdAt: Date.now() - 86400000 * 14,
    },
    {
      id: 'app-mobile',
      name: 'app',
      path: path.join(defaultWorkspaceRoot, 'Projetos', 'Zavorth', 'apps', 'android'),
      createdAt: Date.now() - 86400000 * 7,
    },
  ];

  saveProjects(initial);
  return initial;
}

function saveProjects(projects: readonly ProjectRecord[]): void {
  ensureConfigDir();
  try {
    fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2), 'utf-8');
  } catch (err: unknown) {
    console.error('Failed to save desktop projects:', err);
  }
}

const PLATFORM_NAMES: Readonly<Record<string, SystemPlatform>> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
};

const ARCHITECTURE_NAMES: Readonly<Record<string, SystemArchitecture>> = {
  x64: '64-bit',
  arm64: 'ARM 64-bit',
  ia32: '32-bit',
  arm: '32-bit',
};

interface DesktopHostPreferences {
  terminalBackend: string;
  poolLimits: PoolLimitsConfig;
  screenshotsEnabled: boolean;
  quickEntryEnabled: boolean;
  quickEntryShortcut: string;
  repoScanEnabled: boolean;
  fileReadMaxChars: number;
  allowPrivateUrls: boolean;
  useRealProfile: boolean;
  isolationMode: ExecutionIsolationMode;
  persistentShell: boolean;
  redactSecrets: boolean;
}

const HOST_PREFS_FILE = path.join(ZAVORTH_CONFIG_DIR, 'desktop-host-prefs.json');

const VALID_ISOLATION_MODES: ReadonlySet<ExecutionIsolationMode> = new Set([
  'direct',
  'temp-worktree',
  'docker',
  'wsl',
]);

const DEFAULT_HOST_PREFS: DesktopHostPreferences = {
  terminalBackend: process.platform === 'win32' ? 'powershell' : 'bash',
  poolLimits: POOL_LIMITS_DEFAULTS,
  screenshotsEnabled: true,
  quickEntryEnabled: true,
  quickEntryShortcut: 'CommandOrControl+Shift+Space',
  repoScanEnabled: true,
  fileReadMaxChars: 120_000,
  allowPrivateUrls: true,
  useRealProfile: false,
  isolationMode: 'direct',
  persistentShell: true,
  redactSecrets: true,
};

function loadHostPreferences(): DesktopHostPreferences {
  ensureConfigDir();
  try {
    if (fs.existsSync(HOST_PREFS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(HOST_PREFS_FILE, 'utf-8')) as Partial<DesktopHostPreferences>;
      return {
        terminalBackend:
          typeof parsed.terminalBackend === 'string' && parsed.terminalBackend.trim().length > 0
            ? parsed.terminalBackend.trim()
            : DEFAULT_HOST_PREFS.terminalBackend,
        poolLimits: clampPoolLimits(parsed.poolLimits ?? {}, POOL_LIMITS_DEFAULTS),
        screenshotsEnabled:
          typeof parsed.screenshotsEnabled === 'boolean'
            ? parsed.screenshotsEnabled
            : DEFAULT_HOST_PREFS.screenshotsEnabled,
        quickEntryEnabled:
          typeof parsed.quickEntryEnabled === 'boolean'
            ? parsed.quickEntryEnabled
            : DEFAULT_HOST_PREFS.quickEntryEnabled,
        quickEntryShortcut:
          typeof parsed.quickEntryShortcut === 'string' && parsed.quickEntryShortcut.trim().length > 0
            ? parsed.quickEntryShortcut.trim()
            : DEFAULT_HOST_PREFS.quickEntryShortcut,
        repoScanEnabled:
          typeof parsed.repoScanEnabled === 'boolean'
            ? parsed.repoScanEnabled
            : DEFAULT_HOST_PREFS.repoScanEnabled,
        fileReadMaxChars:
          typeof parsed.fileReadMaxChars === 'number' && parsed.fileReadMaxChars >= 1_000
            ? Math.min(2_000_000, Math.floor(parsed.fileReadMaxChars))
            : DEFAULT_HOST_PREFS.fileReadMaxChars,
        allowPrivateUrls:
          typeof parsed.allowPrivateUrls === 'boolean'
            ? parsed.allowPrivateUrls
            : DEFAULT_HOST_PREFS.allowPrivateUrls,
        useRealProfile:
          typeof parsed.useRealProfile === 'boolean'
            ? parsed.useRealProfile
            : DEFAULT_HOST_PREFS.useRealProfile,
        isolationMode:
          typeof parsed.isolationMode === 'string' && VALID_ISOLATION_MODES.has(parsed.isolationMode as ExecutionIsolationMode)
            ? (parsed.isolationMode as ExecutionIsolationMode)
            : DEFAULT_HOST_PREFS.isolationMode,
        persistentShell:
          typeof parsed.persistentShell === 'boolean'
            ? parsed.persistentShell
            : DEFAULT_HOST_PREFS.persistentShell,
        redactSecrets:
          typeof parsed.redactSecrets === 'boolean'
            ? parsed.redactSecrets
            : DEFAULT_HOST_PREFS.redactSecrets,
      };
    }
  } catch (err) {
    console.error('Failed to read host preferences:', err);
  }
  return { ...DEFAULT_HOST_PREFS };
}

function saveHostPreferences(prefs: DesktopHostPreferences): void {
  ensureConfigDir();
  fs.writeFileSync(HOST_PREFS_FILE, JSON.stringify(prefs, null, 2), 'utf-8');
}

function probeExecutable(commandName: string): Promise<string | undefined> {
  const finder = process.platform === 'win32' ? 'where.exe' : 'which';
  return new Promise((resolve) => {
    execFile(finder, [commandName], { timeout: 2500 }, (error, stdout) => {
      if (error || !stdout) {
        resolve(undefined);
        return;
      }
      const firstLine = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0);
      resolve(firstLine);
    });
  });
}

async function detectTerminalBackends(activeName: string): Promise<TerminalBackendsHostResponse> {
  const candidates: ReadonlyArray<{ name: string; label: string; description: string; bins: readonly string[] }> =
    process.platform === 'win32'
      ? [
          { name: 'pwsh', label: 'PowerShell 7', description: 'pwsh.exe', bins: ['pwsh.exe', 'pwsh'] },
          { name: 'powershell', label: 'Windows PowerShell', description: 'powershell.exe', bins: ['powershell.exe'] },
          { name: 'cmd', label: 'Command Prompt', description: 'cmd.exe', bins: ['cmd.exe'] },
          { name: 'wsl', label: 'WSL', description: 'wsl.exe', bins: ['wsl.exe'] },
          { name: 'bash', label: 'Git Bash', description: 'bash.exe', bins: ['bash.exe', 'bash'] },
        ]
      : [
          { name: 'zsh', label: 'Zsh', description: 'zsh', bins: ['zsh'] },
          { name: 'bash', label: 'Bash', description: 'bash', bins: ['bash'] },
          { name: 'sh', label: 'POSIX Shell', description: 'sh', bins: ['sh'] },
          { name: 'tmux', label: 'tmux', description: 'tmux', bins: ['tmux'] },
        ];

  const resolved = await Promise.all(
    candidates.map(async (item) => {
      let executable: string | undefined;
      for (const bin of item.bins) {
        executable = await probeExecutable(bin);
        if (executable) break;
      }
      const status: TerminalBackendHostInfo['status'] = executable ? 'ready' : 'unavailable';
      return {
        name: item.name,
        label: item.label,
        description: item.description,
        status,
        active: item.name === activeName,
        ...(executable ? { executable } : {}),
      } satisfies TerminalBackendHostInfo;
    }),
  );

  const selected = resolved.find((b) => b.name === activeName && b.status === 'ready')
    ?? resolved.find((b) => b.status === 'ready')
    ?? resolved[0];
  const normalized = resolved.map((b) => ({
    ...b,
    active: b.name === selected.name,
  }));
  return {
    active: selected.name,
    backends: normalized,
  };
}

function normalizePathCase(targetPath: string): string {
  return process.platform === 'win32' ? targetPath.toLowerCase() : targetPath;
}

function isPathInsideRoot(candidatePath: string, rootPath: string): boolean {
  const rel = path.relative(normalizePathCase(rootPath), normalizePathCase(candidatePath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function rejectUnsafePathSyntax(filePath: unknown, purpose: string): string {
  if (typeof filePath !== 'string') {
    throw new Error(`${purpose} failed: path must be a string.`);
  }
  const raw = filePath.trim();
  if (!raw) {
    throw new Error(`${purpose} failed: path is required.`);
  }
  if (raw.includes('\0')) {
    throw new Error(`${purpose} failed: path contains NUL bytes.`);
  }
  if (/^file:/i.test(raw)) {
    throw new Error(`${purpose} blocked: file URLs are not permitted.`);
  }
  const normalized = raw.replace(/\\/g, '/').toLowerCase();
  if (
    normalized.startsWith('//?/') ||
    normalized.startsWith('//./') ||
    normalized.startsWith('globalroot/device/') ||
    normalized.includes('/globalroot/device/')
  ) {
    throw new Error(`${purpose} blocked: Windows device paths are not permitted.`);
  }
  return raw;
}

function sensitiveFileBlockReason(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  const basename = path.basename(normalized);
  const ext = path.extname(basename);

  if (!basename) return null;
  if (normalized.includes('/.ssh/')) return 'SSH key/config files are blocked.';
  if (normalized.includes('/.gnupg/')) return 'GPG key material is blocked.';
  if (normalized.endsWith('/.aws/credentials')) return 'AWS credential files are blocked.';
  if (basename === '.env') return '.env files are blocked because they commonly contain secrets.';
  if (basename.startsWith('.env.')) {
    const suffix = basename.slice('.env.'.length);
    if (!SAFE_ENV_SUFFIXES.has(suffix)) {
      return `${basename} is blocked because it appears to contain environment secrets.`;
    }
  }
  if (PRIVATE_KEY_RE.test(basename) && !basename.endsWith('.pub')) {
    return 'SSH private key files are blocked.';
  }
  if (SENSITIVE_EXTENSIONS.has(ext)) {
    return `${ext} key/certificate files are blocked.`;
  }
  if (basename === '.npmrc' || basename === '.netrc' || basename === '.pypirc') {
    return `${basename} is blocked because it may include auth credentials.`;
  }
  return null;
}

/**
 * Resolves the real filesystem path of the nearest existing ancestor so
 * symlinked directories cannot escape `workspaceRoot` even for not-yet-created files.
 */
function resolveRealPathThroughAncestors(targetPath: string): string {
  const missingSegments: string[] = [];
  let cursor = path.resolve(targetPath);

  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) {
      break;
    }
    missingSegments.unshift(path.basename(cursor));
    cursor = parent;
  }

  const realAncestor = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor;
  return missingSegments.length > 0 ? path.join(realAncestor, ...missingSegments) : realAncestor;
}

function resolveConfinedPath(
  requestedPath: string,
  workspaceRoot: string,
  baseDir: string,
  purpose: string,
): { readonly resolvedPath: string; readonly relativePath: string; readonly realWorkspaceRoot: string } {
  const cleanRequested = rejectUnsafePathSyntax(requestedPath, purpose);
  const resolvedWorkspace = path.resolve(workspaceRoot);
  const realWorkspaceRoot = fs.existsSync(resolvedWorkspace)
    ? fs.realpathSync(resolvedWorkspace)
    : resolvedWorkspace;

  const resolvedBase = path.resolve(baseDir);
  const realBase = resolveRealPathThroughAncestors(resolvedBase);
  if (!isPathInsideRoot(realBase, realWorkspaceRoot)) {
    throw new Error(`${purpose} blocked: base directory escapes workspaceRoot.`);
  }

  const candidate = path.resolve(resolvedBase, cleanRequested);
  const realCandidate = resolveRealPathThroughAncestors(candidate);
  if (!isPathInsideRoot(realCandidate, realWorkspaceRoot)) {
    throw new Error(`${purpose} blocked: path escapes workspaceRoot (${cleanRequested}).`);
  }

  if (fs.existsSync(candidate)) {
    const lstat = fs.lstatSync(candidate);
    if (lstat.isSymbolicLink()) {
      throw new Error(`${purpose} blocked: symbolic links cannot be modified directly.`);
    }
  }

  const relativePath = path.relative(realWorkspaceRoot, realCandidate).replace(/\\/g, '/');
  return { resolvedPath: realCandidate, relativePath, realWorkspaceRoot };
}

function resolveConfinedDirectory(
  requestedDir: string | undefined,
  workspaceRoot: string,
  purpose: string,
): string {
  if (!requestedDir || !requestedDir.trim()) {
    const resolved = path.resolve(workspaceRoot);
    return fs.existsSync(resolved) ? fs.realpathSync(resolved) : resolved;
  }
  const { resolvedPath } = resolveConfinedPath(requestedDir, workspaceRoot, workspaceRoot, purpose);
  if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isDirectory()) {
    throw new Error(`${purpose} failed: directory does not exist (${resolvedPath}).`);
  }
  return resolvedPath;
}

let cachedNodePty: NodePtyModule | null = null;
let ptyLoadAttempted = false;
let spawnHelperChecked = false;

function loadDefaultNodePty(workspaceRoot: string): NodePtyModule | null {
  if (ptyLoadAttempted) {
    return cachedNodePty;
  }
  ptyLoadAttempted = true;
  const req = resolveNodeRequire(workspaceRoot);

  try {
    cachedNodePty = req(NODE_PTY_PACKAGE) as NodePtyModule;
    return cachedNodePty;
  } catch (err: unknown) {
    console.warn('[SystemBridge] Direct node-pty require missed; checking candidate roots:', err);
  }

  const projectRoot = findZavorthProjectRoot(workspaceRoot);
  const candidates = [
    path.resolve(workspaceRoot, 'node_modules', NODE_PTY_PACKAGE),
    path.resolve(projectRoot, 'node_modules', NODE_PTY_PACKAGE),
    path.resolve(process.cwd(), 'node_modules', NODE_PTY_PACKAGE),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        cachedNodePty = req(candidate) as NodePtyModule;
        return cachedNodePty;
      }
    } catch (err: unknown) {
      console.warn(`[SystemBridge] Failed to load node-pty from ${candidate}:`, err);
    }
  }

  return null;
}

function ensurePosixPtySpawnHelper(workspaceRoot: string): void {
  if (spawnHelperChecked || process.platform === 'win32') {
    return;
  }
  spawnHelperChecked = true;
  try {
    const req = resolveNodeRequire(workspaceRoot);
    const pkgPath = req.resolve(`${NODE_PTY_PACKAGE}/package.json`);
    const prebuildsDir = path.join(path.dirname(pkgPath), 'prebuilds');
    if (!fs.existsSync(prebuildsDir)) return;
    for (const archDir of fs.readdirSync(prebuildsDir)) {
      const helperPath = path.join(prebuildsDir, archDir, 'spawn-helper');
      if (fs.existsSync(helperPath)) {
        const stat = fs.statSync(helperPath);
        if ((stat.mode & 0o111) === 0) {
          fs.chmodSync(helperPath, stat.mode | 0o755);
        }
      }
    }
  } catch (error: unknown) {
    console.warn('[SystemBridge] Could not verify node-pty spawn-helper permissions:', error);
  }
}

function isExecutableFile(filePath: string): boolean {
  if (!filePath || !path.isAbsolute(filePath)) return false;
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findCommandOnPath(command: string): string | null {
  const rawPath = process.env.PATH || '';
  for (const entry of rawPath.split(path.delimiter)) {
    if (!entry) continue;
    const candidate = path.join(entry, command);
    if (isExecutableFile(candidate)) {
      return candidate;
    }
  }
  return null;
}

function resolveHostShell(): { readonly command: string; readonly args: string[]; readonly name: string } {
  const override = (process.env.ZAVORTH_DESKTOP_SHELL || '').trim();
  if (override) {
    const resolved = isExecutableFile(override) ? override : findCommandOnPath(override);
    if (resolved) {
      const name = path.basename(resolved).toLowerCase();
      if (name.startsWith('pwsh') || name.startsWith('powershell')) {
        return { command: resolved, args: ['-NoLogo'], name };
      }
      if (name.startsWith('cmd')) {
        return { command: resolved, args: [], name };
      }
      return { command: resolved, args: ['-il'], name: path.basename(resolved) };
    }
  }

  if (process.platform === 'win32') {
    const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
    const pwsh7 = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe');
    const pwshOnPath = findCommandOnPath('pwsh.exe') || findCommandOnPath('pwsh');
    const powershellBuiltin = path.join(
      systemRoot,
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    );

    if (isExecutableFile(pwsh7)) {
      return { command: pwsh7, args: ['-NoLogo'], name: 'pwsh' };
    }
    if (pwshOnPath) {
      return { command: pwshOnPath, args: ['-NoLogo'], name: 'pwsh' };
    }
    if (fs.existsSync(powershellBuiltin)) {
      return { command: powershellBuiltin, args: ['-NoLogo'], name: 'powershell' };
    }
    return { command: process.env.COMSPEC || 'cmd.exe', args: [], name: 'cmd' };
  }

  const posixOverride = (process.env.SHELL || '').trim();
  if (posixOverride && isExecutableFile(posixOverride)) {
    const name = path.basename(posixOverride);
    return {
      command: posixOverride,
      args: name.includes('zsh') || name.includes('bash') ? ['-il'] : ['-i'],
      name,
    };
  }

  for (const candidate of ['/bin/zsh', '/bin/bash', '/bin/sh']) {
    if (isExecutableFile(candidate)) {
      const name = path.basename(candidate);
      return {
        command: candidate,
        args: name === 'sh' ? ['-i'] : ['-il'],
        name,
      };
    }
  }

  return { command: '/bin/sh', args: ['-i'], name: 'sh' };
}

function getSanitizedTerminalEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, val] of Object.entries(process.env)) {
    if (
      typeof val === 'string' &&
      !key.startsWith('npm_config_') &&
      !key.startsWith('npm_package_') &&
      key !== 'NO_COLOR' &&
      key !== 'FORCE_COLOR' &&
      key !== 'COLORFGBG'
    ) {
      env[key] = val;
    }
  }
  env.COLORTERM = 'truecolor';
  env.LC_CTYPE = env.LC_CTYPE || (process.platform === 'darwin' ? 'UTF-8' : env.LANG || 'C.UTF-8');
  env.TERM = 'xterm-256color';
  env.TERM_PROGRAM = 'Zavorth';
  env.TERM_PROGRAM_VERSION = typeof app?.getVersion === 'function' ? app.getVersion() : '2.0.0';
  env.ZAVORTH_DESKTOP_TERMINAL = '1';
  return env;
}

function resolveTerminalCwd(requestedCwd: string | undefined, workspaceRoot: string): string {
  const fallback = fs.existsSync(workspaceRoot) ? workspaceRoot : os.homedir();
  if (!requestedCwd || !requestedCwd.trim()) {
    return fallback;
  }
  const candidate = path.resolve(requestedCwd.trim());
  try {
    const stat = fs.statSync(candidate);
    return stat.isDirectory() ? candidate : path.dirname(candidate);
  } catch {
    return fallback;
  }
}

function probeLoopbackHost(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (active: boolean): void => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(active);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function probeLocalPort(port: number, timeoutMs: number): Promise<boolean> {
  const [ipv4Active, ipv6Active] = await Promise.all([
    probeLoopbackHost('127.0.0.1', port, timeoutMs),
    probeLoopbackHost('::1', port, timeoutMs),
  ]);
  return ipv4Active || ipv6Active;
}

function normalizeDevServerPorts(requestedPorts?: readonly number[]): readonly number[] {
  if (!requestedPorts || requestedPorts.length === 0) {
    return DEFAULT_DEVSERVER_PORTS;
  }
  const unique = new Set<number>();
  for (const rawPort of requestedPorts) {
    if (Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535) {
      unique.add(rawPort);
      if (unique.size >= MAX_DEVSERVER_PORTS) break;
    }
  }
  return Array.from(unique);
}

interface HardenedGitError extends Error {
  stderr?: string;
}

function runHardenedGit(args: readonly string[], cwd: string, gitBin: string): Promise<string> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_OPTIONAL_LOCKS: '0',
    GIT_TERMINAL_PROMPT: '0',
  };

  return new Promise((resolve, reject) => {
    execFile(
      gitBin,
      [...HARDENED_GIT_CONFIG_ARGS, ...args],
      {
        cwd,
        env,
        shell: false,
        windowsHide: true,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: GIT_MAX_BUFFER_BYTES,
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || '').trim();
          const enriched: HardenedGitError = new Error(
            detail || error.message || `git ${args[0] ?? ''} failed`,
          );
          enriched.stderr = detail;
          reject(enriched);
          return;
        }
        resolve(String(stdout || ''));
      },
    );
  });
}

async function tryHardenedGit(args: readonly string[], cwd: string, gitBin: string): Promise<string | null> {
  try {
    return await runHardenedGit(args, cwd, gitBin);
  } catch {
    return null;
  }
}

async function gitHeadExists(cwd: string, gitBin: string): Promise<boolean> {
  const out = await tryHardenedGit(['rev-parse', '--verify', '--quiet', 'HEAD'], cwd, gitBin);
  return out !== null && out.trim().length > 0;
}

function sanitizeGitBranchName(rawName: string): string {
  const sanitized = rawName
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w./-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/\/{2,}/g, '/')
    .replace(/\.{2,}/g, '.')
    .replace(/^[-./]+|[-./]+$/g, '');
  if (!sanitized || sanitized.startsWith('-')) {
    throw new Error('A valid git branch name is required.');
  }
  return sanitized;
}

function slugifyWorktreeName(rawName: string): string {
  const slug = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || 'work';
}

function uniqueWorktreeDir(baseDir: string): string {
  let candidate = baseDir;
  let counter = 1;
  while (fs.existsSync(candidate)) {
    counter += 1;
    candidate = `${baseDir}-${counter}`;
  }
  return candidate;
}

function parseWorktreeList(porcelain: string): WorkspaceGitWorktreeInfo[] {
  const entries: WorkspaceGitWorktreeInfo[] = [];
  let current: {
    path: string;
    branch: string | null;
    detached: boolean;
    locked: boolean;
  } | null = null;

  for (const rawLine of porcelain.split('\n')) {
    const line = rawLine.trimEnd();
    if (line.startsWith('worktree ')) {
      if (current) {
        entries.push({ ...current, isMain: entries.length === 0 });
      }
      current = {
        path: line.slice('worktree '.length).trim(),
        branch: null,
        detached: false,
        locked: false,
      };
    } else if (!current) {
      continue;
    } else if (line.startsWith('branch ')) {
      current.branch = line.slice('branch '.length).trim().replace(/^refs\/heads\//, '');
    } else if (line === 'detached') {
      current.detached = true;
    } else if (line.startsWith('locked')) {
      current.locked = true;
    }
  }

  if (current) {
    entries.push({ ...current, isMain: entries.length === 0 });
  }
  return entries;
}

function sanitizeGitSha(rawSha: unknown): string {
  if (typeof rawSha !== 'string') {
    throw new Error('A valid git commit SHA is required.');
  }
  const trimmed = rawSha.trim();
  if (!/^[0-9a-f]{4,64}$/i.test(trimmed)) {
    throw new Error(`Invalid git commit SHA: ${trimmed || '<empty>'}`);
  }
  return trimmed;
}

function parseGitCommitRecord(rawRecord: string): WorkspaceGitCommit | null {
  const trimmed = rawRecord.trim();
  if (!trimmed) return null;
  const [
    sha = '',
    shortSha = '',
    parentsRaw = '',
    subject = '',
    author = '',
    relativeDate = '',
    refsRaw = '',
  ] = trimmed.split('\x1f');
  const cleanSha = sha.trim();
  if (!cleanSha) return null;
  const parents = parentsRaw.trim() ? parentsRaw.trim().split(/\s+/).filter(Boolean) : [];
  const refs = refsRaw.trim()
    ? refsRaw
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
    : [];
  return {
    sha: cleanSha,
    shortSha: shortSha.trim() || cleanSha.slice(0, 7),
    parents,
    subject,
    author,
    relativeDate,
    refs,
  };
}

function formatRelativeUnixTime(epochSeconds: number): string {
  if (!Number.isFinite(epochSeconds) || epochSeconds <= 0) {
    return 'unknown';
  }
  const deltaSeconds = Math.max(0, Math.floor(Date.now() / 1000) - epochSeconds);
  if (deltaSeconds < 60) return 'just now';
  const minutes = Math.floor(deltaSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

function parseGitBlamePorcelain(porcelain: string): WorkspaceGitBlameLine[] {
  const commitCache = new Map<string, { author: string; authorTime: number }>();
  const lines: WorkspaceGitBlameLine[] = [];
  const rawLines = porcelain.split('\n');

  let currentSha = '';
  let currentLineNum = 0;
  let pendingAuthor: string | null = null;
  let pendingAuthorTime: number | null = null;

  for (const rawLine of rawLines) {
    if (rawLine.startsWith('\t')) {
      if (currentSha && currentLineNum > 0) {
        const cached = commitCache.get(currentSha);
        const author = pendingAuthor ?? cached?.author ?? 'Unknown';
        const authorTime = pendingAuthorTime ?? cached?.authorTime ?? 0;
        if (pendingAuthor !== null || pendingAuthorTime !== null) {
          commitCache.set(currentSha, { author, authorTime });
        }
        const isUncommitted = /^0+$/.test(currentSha);
        lines.push({
          lineNumber: currentLineNum,
          sha: currentSha,
          shortSha: currentSha.slice(0, 7),
          author: isUncommitted ? 'Uncommitted' : author,
          relativeDate: isUncommitted ? 'uncommitted' : formatRelativeUnixTime(authorTime),
          content: rawLine.slice(1).replace(/\r$/, ''),
        });
      }
      currentSha = '';
      currentLineNum = 0;
      pendingAuthor = null;
      pendingAuthorTime = null;
      continue;
    }

    if (!currentSha) {
      const headerMatch = rawLine.match(/^([0-9a-f]{40,64})\s+\d+\s+(\d+)(?:\s+\d+)?$/i);
      if (headerMatch) {
        currentSha = headerMatch[1];
        currentLineNum = Number.parseInt(headerMatch[2], 10);
      }
      continue;
    }

    if (rawLine.startsWith('author ')) {
      pendingAuthor = rawLine.slice('author '.length).trim();
    } else if (rawLine.startsWith('author-time ')) {
      const parsedTime = Number.parseInt(rawLine.slice('author-time '.length).trim(), 10);
      if (Number.isFinite(parsedTime)) {
        pendingAuthorTime = parsedTime;
      }
    }
  }

  return lines;
}

async function resolveDefaultBranchName(cwd: string, gitBin: string): Promise<string | null> {
  const remoteHead = await tryHardenedGit(
    ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'],
    cwd,
    gitBin,
  );
  if (remoteHead) {
    const trimmed = remoteHead.trim();
    if (trimmed && trimmed !== 'origin/HEAD') {
      return trimmed.replace(/^origin\//, '');
    }
  }
  for (const candidate of ['main', 'master']) {
    const verified = await tryHardenedGit(
      ['show-ref', '--verify', '--quiet', `refs/heads/${candidate}`],
      cwd,
      gitBin,
    );
    if (verified !== null) {
      return candidate;
    }
  }
  return null;
}

function inferLanguage(ext: string): string {
  switch (ext) {
    case 'ts':
    case 'tsx':
      return 'typescript';
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return 'javascript';
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
    case 'scss':
    case 'less':
      return 'css';
    case 'json':
      return 'json';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'py':
      return 'python';
    case 'rs':
      return 'rust';
    case 'go':
      return 'go';
    case 'sh':
    case 'bash':
    case 'ps1':
      return 'shell';
    case 'yaml':
    case 'yml':
      return 'yaml';
    case 'sql':
      return 'sql';
    default:
      return 'plaintext';
  }
}

const VALID_WINDOW_MATERIALS = new Set<WindowMaterial>(['none', 'mica', 'acrylic']);
const DEFAULT_CLOSE_GUARD_STATE: WindowActiveTasksPayload = {
  hasActiveTasks: false,
  confirmOnClose: false,
};
const windowActiveTasksMap = new WeakMap<BrowserWindow, WindowActiveTasksPayload>();

/** Returns the active-tasks close-guard state tracked for a BrowserWindow. */
export function getWindowCloseGuardState(window: BrowserWindow): WindowActiveTasksPayload {
  return windowActiveTasksMap.get(window) ?? DEFAULT_CLOSE_GUARD_STATE;
}

export function registerSystemBridge(
  mainWindow: BrowserWindow,
  workspaceRoot: string,
  options?: SystemBridgeOptions,
): () => void {
  const registeredChannels: string[] = [];
  const terminalSessions = new Map<string, ActiveTerminalSession>();
  const gitBin = options?.gitBin || 'git';
  const portProbe = options?.probePort ?? probeLocalPort;

  const registerHandler = <TArgs extends unknown[], TResult>(
    channel: string,
    handler: (event: Electron.IpcMainInvokeEvent, ...args: TArgs) => TResult,
  ): void => {
    ipcMain.handle(
      channel,
      handler as unknown as (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => unknown,
    );
    registeredChannels.push(channel);
  };

  const handleGetInfo = (): SystemInfo => ({
    platform: PLATFORM_NAMES[process.platform] ?? 'Other',
    architecture: ARCHITECTURE_NAMES[process.arch] ?? 'Other',
    electronVersion: process.versions.electron,
    appVersion: app.getVersion(),
  });

  const handleSetTitleBarOverlay = (
    _event: Electron.IpcMainInvokeEvent,
    payload: TitleBarOverlayPayload,
  ): void => {
    if (!usesWindowControlsOverlay(process.platform)) return;
    if (mainWindow.isDestroyed()) return;

    mainWindow.setTitleBarOverlay({
      color: payload.color,
      symbolColor: payload.symbolColor,
      height: payload.height,
    });
  };

  const handleSetWindowMaterial = (
    _event: Electron.IpcMainInvokeEvent,
    material: WindowMaterial,
  ): void => {
    if (process.platform !== 'win32') return;
    if (mainWindow.isDestroyed()) return;
    if (!VALID_WINDOW_MATERIALS.has(material)) return;
    try {
      mainWindow.setBackgroundMaterial(material);
    } catch (err: unknown) {
      console.warn('[SystemBridge] Failed to set window background material:', err);
    }
  };

  const handleShowNotification = (
    _event: Electron.IpcMainInvokeEvent,
    payload: DesktopNotificationPayload,
  ): void => {
    if (!payload || typeof payload.title !== 'string' || typeof payload.body !== 'string') {
      return;
    }
    if (!Notification.isSupported()) return;
    try {
      const notification = new Notification({
        title: payload.title.trim() || 'Zavorth',
        body: payload.body,
      });
      notification.show();
    } catch (err: unknown) {
      console.warn('[SystemBridge] Failed to show desktop notification:', err);
    }
  };

  const handleSetActiveTasks = (
    event: Electron.IpcMainInvokeEvent,
    payload: WindowActiveTasksPayload,
  ): void => {
    const targetWindow = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
    if (targetWindow.isDestroyed()) return;
    windowActiveTasksMap.set(targetWindow, {
      hasActiveTasks: Boolean(payload?.hasActiveTasks),
      confirmOnClose: Boolean(payload?.confirmOnClose),
    });
  };

  const handleListProjects = (): ProjectRecord[] => loadSavedProjects(workspaceRoot);

  const handleOpenDialog = async (
    _event: Electron.IpcMainInvokeEvent,
    request?: OpenDirectoryRequest,
  ): Promise<OpenDirectoryResult> => {
    const title = request?.title?.trim();
    const result = await dialog.showOpenDialog(mainWindow, {
      ...(title ? { title } : {}),
      properties: ['openDirectory', 'createDirectory'],
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const selectedPath = result.filePaths[0];
    return {
      canceled: false,
      path: selectedPath,
      name: path.basename(selectedPath),
    };
  };

  const handleAddProject = (
    _event: Electron.IpcMainInvokeEvent,
    payload: { path: string; name?: string },
  ): ProjectRecord => {
    const current = loadSavedProjects(workspaceRoot);
    const existing = current.find((p) => path.resolve(p.path) === path.resolve(payload.path));
    if (existing) {
      return existing;
    }

    const name = payload.name?.trim() || path.basename(payload.path) || 'New Project';
    const newRecord: ProjectRecord = {
      id: `proj-${Date.now()}`,
      name,
      path: path.resolve(payload.path),
      createdAt: Date.now(),
    };

    saveProjects([newRecord, ...current]);
    return newRecord;
  };

  const handleDeleteProject = (
    _event: Electron.IpcMainInvokeEvent,
    payload: { id: string },
  ): boolean => {
    const current = loadSavedProjects(workspaceRoot);
    saveProjects(current.filter((p) => p.id !== payload.id));
    return true;
  };

  const handleOpenExplorer = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { path: string },
  ): Promise<boolean> => {
    try {
      const resolvedPath = path.resolve(payload.path || workspaceRoot);
      if (fs.existsSync(resolvedPath)) {
        const stats = fs.statSync(resolvedPath);
        if (stats.isDirectory()) {
          await shell.openPath(resolvedPath);
        } else {
          shell.showItemInFolder(resolvedPath);
        }
        return true;
      }
      await shell.openPath(workspaceRoot);
      return true;
    } catch (error: unknown) {
      console.error('[SystemBridge] Failed to open path in explorer:', error);
      return false;
    }
  };

  const IGNORED_TREE_DIRS = new Set([
    'node_modules',
    '.git',
    'dist',
    'build',
    '.gemini',
    '.turbo',
    '.next',
    '.cache',
    'coverage',
    '.vscode',
    '.idea',
    '__pycache__',
  ]);

  const parseGitUnifiedDiff = (diffOutput: string): WorkspaceDiffItem[] => {
    const items: WorkspaceDiffItem[] = [];
    const fileChunks = diffOutput.split(/^diff --git /m);

    for (const chunk of fileChunks) {
      if (!chunk.trim()) continue;
      const lines = chunk.split('\n');
      const headerLine = lines[0] || '';
      const match = headerLine.match(/a\/(.+?)\s+b\/(.+)/);
      const fileName = match ? match[2].trim() : lines[0].split(' ').pop() || 'unknown';

      let additions = 0;
      let deletions = 0;
      const hunks: WorkspaceDiffHunk[] = [];

      let currentOldLine = 1;
      let currentNewLine = 1;

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (line.startsWith('@@ ')) {
          const rangeMatch = line.match(/@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/);
          if (rangeMatch) {
            currentOldLine = parseInt(rangeMatch[1], 10);
            currentNewLine = parseInt(rangeMatch[2], 10);
          }
          continue;
        }
        if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('index ')) {
          continue;
        }

        if (line.startsWith('+')) {
          additions++;
          hunks.push({
            oldLine: currentOldLine,
            newLine: currentNewLine,
            type: 'add',
            content: line.slice(1),
          });
          currentNewLine++;
        } else if (line.startsWith('-')) {
          deletions++;
          hunks.push({
            oldLine: currentOldLine,
            newLine: currentNewLine,
            type: 'del',
            content: line.slice(1),
          });
          currentOldLine++;
        } else if (line.startsWith(' ')) {
          hunks.push({
            oldLine: currentOldLine,
            newLine: currentNewLine,
            type: 'context',
            content: line.slice(1),
          });
          currentOldLine++;
          currentNewLine++;
        }
      }

      if (hunks.length > 0 || additions > 0 || deletions > 0) {
        items.push({ file: fileName, additions, deletions, hunks });
      }
    }

    return items;
  };

  const buildTree = (
    dirPath: string,
    rootPath: string,
    depth: number,
    maxDepth: number,
  ): FileTreeNode[] => {
    if (depth > maxDepth || !fs.existsSync(dirPath)) return [];
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      const nodes: FileTreeNode[] = [];

      const sorted = entries.slice().sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      });

      for (const entry of sorted) {
        if (IGNORED_TREE_DIRS.has(entry.name)) continue;
        if (entry.name.startsWith('.DS_Store') || entry.name.endsWith('.tmp')) continue;

        const fullPath = path.join(dirPath, entry.name);
        const relativePath = path.relative(rootPath, fullPath).replace(/\\/g, '/');

        if (entry.isDirectory()) {
          nodes.push({
            name: entry.name,
            path: fullPath,
            relativePath,
            isDirectory: true,
            children: buildTree(fullPath, rootPath, depth + 1, maxDepth),
          });
        } else {
          let size = 0;
          try {
            size = fs.statSync(fullPath).size;
          } catch (statErr: unknown) {
            console.warn(`[SystemBridge] Unable to stat file ${fullPath}:`, statErr);
          }
          const ext = path.extname(entry.name).replace(/^\./, '').toLowerCase();
          nodes.push({
            name: entry.name,
            path: fullPath,
            relativePath,
            isDirectory: false,
            extension: ext,
            size,
          });
        }
      }
      return nodes;
    } catch (err: unknown) {
      console.error('Failed to read directory:', dirPath, err);
      return [];
    }
  };

  const handleWorkspaceReadTree = (
    _event: Electron.IpcMainInvokeEvent,
    payload?: WorkspaceReadTreePayload,
  ): readonly FileTreeNode[] => {
    const scanRoot =
      payload?.rootPath && fs.existsSync(payload.rootPath)
        ? path.resolve(payload.rootPath)
        : path.resolve(workspaceRoot);
    const maxDepth = payload?.maxDepth ?? 4;
    return buildTree(scanRoot, scanRoot, 0, maxDepth);
  };

  const handleWorkspaceReadFile = (
    _event: Electron.IpcMainInvokeEvent,
    payload: WorkspaceReadFilePayload,
  ): ReadFileResult => {
    const cleanPath = rejectUnsafePathSyntax(payload?.filePath, 'Workspace read');
    const resolvedBase = payload?.rootPath
      ? path.resolve(rejectUnsafePathSyntax(payload.rootPath, 'Workspace read root'))
      : path.resolve(workspaceRoot);
    const targetPath = path.isAbsolute(cleanPath)
      ? path.resolve(cleanPath)
      : path.resolve(resolvedBase, cleanPath);

    const sensitiveReason = sensitiveFileBlockReason(targetPath);
    if (sensitiveReason) {
      throw new Error(`Workspace read blocked: ${sensitiveReason}`);
    }

    if (!fs.existsSync(targetPath)) {
      throw new Error(`File does not exist: ${targetPath}`);
    }

    const lstat = fs.lstatSync(targetPath);
    if (lstat.isSymbolicLink()) {
      throw new Error('Workspace read blocked: symbolic links cannot be read directly.');
    }

    const realTarget = fs.realpathSync(targetPath);
    if (payload?.rootPath || !path.isAbsolute(cleanPath)) {
      const realBase = fs.existsSync(resolvedBase) ? fs.realpathSync(resolvedBase) : resolvedBase;
      if (!isPathInsideRoot(realTarget, realBase)) {
        throw new Error(`Workspace read blocked: path escapes root (${cleanPath}).`);
      }
    }

    const stats = fs.statSync(realTarget);
    const relativePath = payload?.rootPath
      ? path.relative(resolvedBase, realTarget).replace(/\\/g, '/')
      : path.basename(realTarget);
    if (stats.size > 2 * 1024 * 1024) {
      return {
        path: realTarget,
        relativePath,
        content: '// [File exceeds 2MB preview limit]',
        language: 'plaintext',
        size: stats.size,
        mtimeMs: stats.mtimeMs,
      };
    }
    const content = fs.readFileSync(realTarget, 'utf-8');
    const ext = path.extname(realTarget).replace(/^\./, '').toLowerCase();
    return {
      path: realTarget,
      relativePath,
      content,
      language: inferLanguage(ext),
      size: stats.size,
      mtimeMs: stats.mtimeMs,
    };
  };

  const handleWorkspaceWriteFile = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: WorkspaceWriteFilePayload,
  ): Promise<WriteFileResult> => {
    if (!payload || typeof payload.content !== 'string') {
      throw new Error('Workspace write failed: string content is required.');
    }
    const byteLength = Buffer.byteLength(payload.content, 'utf8');
    if (byteLength > MAX_WRITE_FILE_BYTES) {
      throw new Error(
        `Workspace write blocked: content exceeds ${MAX_WRITE_FILE_BYTES} byte limit.`,
      );
    }

    const baseDir = payload.rootPath
      ? resolveConfinedPath(payload.rootPath, workspaceRoot, workspaceRoot, 'Workspace write root').resolvedPath
      : path.resolve(workspaceRoot);

    const { resolvedPath, relativePath } = resolveConfinedPath(
      payload.filePath,
      workspaceRoot,
      baseDir,
      'Workspace write',
    );

    const sensitiveReason = sensitiveFileBlockReason(resolvedPath);
    if (sensitiveReason) {
      throw new Error(`Workspace write blocked: ${sensitiveReason}`);
    }

    if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isDirectory()) {
      throw new Error(`Workspace write failed: target is a directory (${resolvedPath}).`);
    }

    await fs.promises.mkdir(path.dirname(resolvedPath), { recursive: true });
    await fs.promises.writeFile(resolvedPath, payload.content, 'utf8');
    const stat = await fs.promises.stat(resolvedPath);

    return {
      path: resolvedPath,
      relativePath,
      size: byteLength,
      mtimeMs: stat.mtimeMs,
    };
  };

  const handleWorkspaceSearchContent = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: WorkspaceSearchContentPayload,
  ): Promise<readonly WorkspaceSearchMatch[]> => {
    const rawQuery = typeof payload?.query === 'string' ? payload.query : '';
    if (!rawQuery.trim()) {
      return [];
    }

    const searchRoot = resolveConfinedDirectory(
      payload.rootPath,
      workspaceRoot,
      'Workspace search',
    );
    const maxMatches = Math.max(
      1,
      Math.min(MAX_SEARCH_MATCHES, Math.floor(Number(payload.maxResults ?? MAX_SEARCH_MATCHES) || MAX_SEARCH_MATCHES)),
    );
    const caseSensitive = Boolean(payload.caseSensitive);
    const needle = caseSensitive ? rawQuery : rawQuery.toLowerCase();
    const matches: WorkspaceSearchMatch[] = [];

    const walkAndSearch = async (dirPath: string): Promise<void> => {
      if (matches.length >= maxMatches) return;
      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
      } catch (err: unknown) {
        console.warn(`[SystemBridge] Skipping unreadable directory during search (${dirPath}):`, err);
        return;
      }

      entries.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
      );

      for (const entry of entries) {
        if (matches.length >= maxMatches) break;
        if (entry.isSymbolicLink()) continue;

        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          if (IGNORED_TREE_DIRS.has(entry.name)) continue;
          await walkAndSearch(fullPath);
          continue;
        }

        if (!entry.isFile()) continue;

        let realFilePath: string;
        try {
          realFilePath = await fs.promises.realpath(fullPath);
        } catch {
          continue;
        }
        if (!isPathInsideRoot(realFilePath, searchRoot)) {
          continue;
        }
        if (sensitiveFileBlockReason(realFilePath)) {
          continue;
        }

        let stat: fs.Stats;
        try {
          stat = await fs.promises.stat(realFilePath);
        } catch {
          continue;
        }
        if (!stat.isFile() || stat.size === 0 || stat.size > MAX_SEARCH_FILE_BYTES) {
          continue;
        }

        let buffer: Buffer;
        try {
          buffer = await fs.promises.readFile(realFilePath);
        } catch {
          continue;
        }
        if (buffer.includes(0)) {
          continue;
        }

        const relativePath = path.relative(searchRoot, realFilePath).replace(/\\/g, '/');
        const lines = buffer.toString('utf8').split(/\r?\n/);
        for (let idx = 0; idx < lines.length; idx++) {
          const lineText = lines[idx];
          const haystack = caseSensitive ? lineText : lineText.toLowerCase();
          const colIdx = haystack.indexOf(needle);
          if (colIdx < 0) continue;

          matches.push({
            path: realFilePath,
            relativePath,
            line: idx + 1,
            column: colIdx + 1,
            preview: lineText.trim().slice(0, MAX_SEARCH_PREVIEW_CHARS),
          });

          if (matches.length >= maxMatches) break;
        }
      }
    };

    await walkAndSearch(searchRoot);
    return matches;
  };

  const handleWorkspaceGetDiff = async (
    _event: Electron.IpcMainInvokeEvent,
    payload?: WorkspaceGetDiffPayload,
  ): Promise<WorkspaceGetDiffResult> => {
    const targetCwd =
      payload?.cwd && fs.existsSync(payload.cwd)
        ? path.resolve(payload.cwd)
        : path.resolve(workspaceRoot);

    const branchOut = await tryHardenedGit(['rev-parse', '--abbrev-ref', 'HEAD'], targetCwd, gitBin);
    const branch = branchOut?.trim() || 'main';

    let diffOut = await tryHardenedGit(['diff', 'HEAD'], targetCwd, gitBin);
    if (!diffOut || !diffOut.trim()) {
      diffOut = await tryHardenedGit(['diff'], targetCwd, gitBin);
    }

    const parsed = parseGitUnifiedDiff(diffOut || '');
    let totalAdditions = 0;
    let totalDeletions = 0;
    for (const fileDiff of parsed) {
      totalAdditions += fileDiff.additions;
      totalDeletions += fileDiff.deletions;
    }

    return {
      branch,
      files: parsed,
      totalAdditions,
      totalDeletions,
    };
  };

  const handleDevServerList = async (
    _event: Electron.IpcMainInvokeEvent,
    payload?: DevServerListPayload,
  ): Promise<readonly DevServerCandidate[]> => {
    const ports = normalizeDevServerPorts(payload?.ports);
    const rawTimeout = payload?.timeoutMs ?? DEFAULT_DEVSERVER_TIMEOUT_MS;
    const timeoutMs = Math.max(50, Math.min(2000, Math.round(rawTimeout)));

    const probes = await Promise.all(
      ports.map(async (port): Promise<DevServerCandidate | null> => {
        const active = await portProbe(port, timeoutMs);
        if (!active) return null;
        return {
          port,
          url: `http://localhost:${port}`,
          detectedAt: Date.now(),
          status: 'active',
        };
      }),
    );

    return probes.filter((candidate): candidate is DevServerCandidate => candidate !== null);
  };

  const resolveGitTargetRel = (rawFilePath: string, cwd: string, op: string): string => {
    const { relativePath } = resolveConfinedPath(rawFilePath, cwd, cwd, `Git ${op}`);
    if (!relativePath || relativePath.startsWith('-')) {
      throw new Error(`Git ${op} blocked: invalid target path.`);
    }
    return relativePath;
  };

  const executeGitStage = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'stage' }>,
  ): Promise<WorkspaceGitOpResult> => {
    const args = payload.filePath
      ? ['add', '--', resolveGitTargetRel(payload.filePath, cwd, 'stage')]
      : ['add', '-A'];
    await runHardenedGit(args, cwd, gitBin);
    return { ok: true, op: 'stage' };
  };

  const executeGitUnstage = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'unstage' }>,
  ): Promise<WorkspaceGitOpResult> => {
    const hasHead = await gitHeadExists(cwd, gitBin);
    if (payload.filePath) {
      const rel = resolveGitTargetRel(payload.filePath, cwd, 'unstage');
      const args = hasHead ? ['reset', '-q', 'HEAD', '--', rel] : ['rm', '--cached', '-q', '--', rel];
      await runHardenedGit(args, cwd, gitBin);
      return { ok: true, op: 'unstage' };
    }
    const args = hasHead ? ['reset', '-q', 'HEAD'] : ['rm', '-r', '--cached', '-q', '.'];
    await runHardenedGit(args, cwd, gitBin);
    return { ok: true, op: 'unstage' };
  };

  const executeGitRevert = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'revert' }>,
  ): Promise<WorkspaceGitOpResult> => {
    const hasHead = await gitHeadExists(cwd, gitBin);
    if (!payload.filePath) {
      if (hasHead) {
        await runHardenedGit(['reset', '-q', 'HEAD'], cwd, gitBin);
        await runHardenedGit(['checkout', 'HEAD', '--', '.'], cwd, gitBin);
      }
      await runHardenedGit(['clean', '-fd'], cwd, gitBin);
      return { ok: true, op: 'revert' };
    }

    const rel = resolveGitTargetRel(payload.filePath, cwd, 'revert');
    if (hasHead) {
      await tryHardenedGit(['reset', '-q', 'HEAD', '--', rel], cwd, gitBin);
      const inHead = await tryHardenedGit(['cat-file', '-e', `HEAD:${rel}`], cwd, gitBin);
      if (inHead !== null) {
        await runHardenedGit(['checkout', 'HEAD', '--', rel], cwd, gitBin);
      }
    } else {
      await tryHardenedGit(['rm', '--cached', '-f', '-q', '--', rel], cwd, gitBin);
    }
    const status = (await tryHardenedGit(['status', '--porcelain', '--', rel], cwd, gitBin)) ?? '';
    if (status.trim().startsWith('??')) {
      await runHardenedGit(['clean', '-fd', '--', rel], cwd, gitBin);
    }
    return { ok: true, op: 'revert' };
  };

  const executeGitCommit = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'commit' }>,
  ): Promise<WorkspaceGitOpResult> => {
    const message = typeof payload.message === 'string' ? payload.message.trim() : '';
    if (!message) {
      throw new Error('Commit message is required.');
    }
    if (payload.scope === 'all') {
      await runHardenedGit(['add', '-A'], cwd, gitBin);
    }
    const stagedFiles = (await runHardenedGit(['diff', '--cached', '--name-only'], cwd, gitBin)).trim();
    if (!stagedFiles) {
      throw new Error('Nothing staged to commit.');
    }
    await runHardenedGit(['commit', '-m', message], cwd, gitBin);
    const commitSha = (await runHardenedGit(['rev-parse', 'HEAD'], cwd, gitBin)).trim();
    return { ok: true, op: 'commit', commitSha };
  };

  const executeGitBranches = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'branches' }>,
  ): Promise<WorkspaceGitOpResult> => {
    if (payload.action === 'switch') {
      const targetBranch = sanitizeGitBranchName(payload.branch ?? '');
      await runHardenedGit(['switch', targetBranch], cwd, gitBin);
      return { ok: true, op: 'branches', branch: targetBranch };
    }

    const [currentRaw, localRaw, remoteRaw, worktreeRaw, trunk] = await Promise.all([
      tryHardenedGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd, gitBin),
      runHardenedGit(
        ['for-each-ref', '--format=%(refname:short)', '--sort=-committerdate', 'refs/heads'],
        cwd,
        gitBin,
      ),
      runHardenedGit(
        ['for-each-ref', '--format=%(refname:short)', '--sort=-committerdate', 'refs/remotes'],
        cwd,
        gitBin,
      ),
      runHardenedGit(['worktree', 'list', '--porcelain'], cwd, gitBin),
      resolveDefaultBranchName(cwd, gitBin),
    ]);

    const worktrees = parseWorktreeList(worktreeRaw);
    const pathByBranch = new Map(
      worktrees.filter((tree) => tree.branch).map((tree) => [tree.branch as string, tree.path]),
    );
    const locals = localRaw.split('\n').map((line) => line.trim()).filter(Boolean);
    const localSet = new Set(locals);
    const remotes = remoteRaw
      .split('\n')
      .map((line) => line.trim())
      .filter(
        (name) =>
          Boolean(name) && !name.endsWith('/HEAD') && !localSet.has(name.slice(name.indexOf('/') + 1)),
      );

    const branches: WorkspaceGitBranchInfo[] = [
      ...locals.map((name) => ({
        name,
        checkedOut: pathByBranch.has(name),
        isDefault: Boolean(trunk && name === trunk),
        isRemote: false,
        worktreePath: pathByBranch.get(name) ?? null,
      })),
      ...remotes.map((name) => ({
        name,
        checkedOut: false,
        isDefault: false,
        isRemote: true,
        worktreePath: null,
      })),
    ];

    return {
      ok: true,
      op: 'branches',
      branch: currentRaw?.trim() || null,
      branches,
    };
  };

  const executeGitWorktree = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'worktree' }>,
  ): Promise<WorkspaceGitOpResult> => {
    const listOut = await runHardenedGit(['worktree', 'list', '--porcelain'], cwd, gitBin);
    const worktrees = parseWorktreeList(listOut);
    const mainRoot = worktrees.find((tree) => tree.isMain)?.path ?? cwd;

    if (payload.action === 'list') {
      return { ok: true, op: 'worktree', worktrees };
    }

    if (payload.action === 'add') {
      const confinedMainRoot = resolveConfinedDirectory(mainRoot, workspaceRoot, 'Worktree root');
      if (payload.existingBranch) {
        const branch = sanitizeGitBranchName(payload.existingBranch);
        const targetDir = uniqueWorktreeDir(
          path.join(confinedMainRoot, '.worktrees', slugifyWorktreeName(branch)),
        );
        resolveConfinedPath(targetDir, workspaceRoot, confinedMainRoot, 'Worktree add');
        await runHardenedGit(['worktree', 'add', targetDir, branch], confinedMainRoot, gitBin);
        return {
          ok: true,
          op: 'worktree',
          worktree: { path: targetDir, branch, repoRoot: confinedMainRoot },
        };
      }

      const slug = slugifyWorktreeName(payload.name || `work-${Date.now().toString(36)}`);
      const branch = payload.branch ? sanitizeGitBranchName(payload.branch) : `zavorth/${slug}`;
      const targetDir = uniqueWorktreeDir(path.join(confinedMainRoot, '.worktrees', slug));
      resolveConfinedPath(targetDir, workspaceRoot, confinedMainRoot, 'Worktree add');

      const args = ['worktree', 'add', '-b', branch, targetDir];
      if (payload.base) {
        args.push(sanitizeGitBranchName(payload.base));
      }
      await runHardenedGit(args, confinedMainRoot, gitBin);
      return {
        ok: true,
        op: 'worktree',
        worktree: { path: targetDir, branch, repoRoot: confinedMainRoot },
      };
    }

    if (payload.action === 'remove') {
      if (!payload.worktreePath) {
        throw new Error('worktreePath is required to remove a worktree.');
      }
      const { resolvedPath } = resolveConfinedPath(
        payload.worktreePath,
        workspaceRoot,
        workspaceRoot,
        'Worktree remove',
      );
      const args = payload.force
        ? ['worktree', 'remove', '--force', resolvedPath]
        : ['worktree', 'remove', resolvedPath];
      await runHardenedGit(args, mainRoot, gitBin);
      return { ok: true, op: 'worktree' };
    }

    throw new Error(`Unsupported worktree action: ${String(payload.action)}`);
  };

  const executeGitLog = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'log' }>,
  ): Promise<WorkspaceGitOpResult> => {
    if (!(await gitHeadExists(cwd, gitBin))) {
      return { ok: true, op: 'log', commits: [] };
    }
    const limit = Math.max(1, Math.min(200, Math.floor(Number(payload.limit ?? 40) || 40)));
    const rawOut = await runHardenedGit(
      ['log', '-n', String(limit), '--topo-order', `--format=${GIT_COMMIT_LOG_FORMAT}`],
      cwd,
      gitBin,
    );
    const commits: WorkspaceGitCommit[] = [];
    for (const rawRecord of rawOut.split('\x1e')) {
      const parsed = parseGitCommitRecord(rawRecord);
      if (parsed) {
        commits.push(parsed);
      }
    }
    return { ok: true, op: 'log', commits };
  };

  const executeGitCommitDetail = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'commit-detail' }>,
  ): Promise<WorkspaceGitOpResult> => {
    const sha = sanitizeGitSha(payload.sha);
    const showOut = await runHardenedGit(
      ['show', '-m', '--first-parent', `--format=${GIT_COMMIT_LOG_FORMAT}`, '--patch', '--unified=3', sha],
      cwd,
      gitBin,
    );
    const sepIdx = showOut.indexOf('\x1e');
    const metaRaw = sepIdx >= 0 ? showOut.slice(0, sepIdx) : showOut;
    const diffRaw = sepIdx >= 0 ? showOut.slice(sepIdx + 1) : '';
    const commit = parseGitCommitRecord(metaRaw);
    if (!commit) {
      throw new Error(`Commit not found: ${sha}`);
    }
    const files = parseGitUnifiedDiff(diffRaw);
    const commitDetail: WorkspaceGitCommitDetail = { commit, files };
    return { ok: true, op: 'commit-detail', commitDetail };
  };

  const executeGitBlame = async (
    cwd: string,
    payload: Extract<WorkspaceGitOpPayload, { op: 'blame' }>,
  ): Promise<WorkspaceGitOpResult> => {
    if (!(await gitHeadExists(cwd, gitBin))) {
      return { ok: true, op: 'blame', blameLines: [] };
    }
    const rel = resolveGitTargetRel(payload.filePath, cwd, 'blame');
    const sensitiveReason = sensitiveFileBlockReason(path.join(cwd, rel));
    if (sensitiveReason) {
      throw new Error(`Git blame blocked: ${sensitiveReason}`);
    }
    const porcelain = await runHardenedGit(['blame', '--porcelain', '--', rel], cwd, gitBin);
    const blameLines = parseGitBlamePorcelain(porcelain);
    return { ok: true, op: 'blame', blameLines };
  };

  const handleWorkspaceGitOp = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: WorkspaceGitOpPayload,
  ): Promise<WorkspaceGitOpResult> => {
    if (!payload || typeof payload.op !== 'string') {
      throw new Error('Workspace git operation requires an op.');
    }

    const cwd = resolveConfinedDirectory(payload.cwd, workspaceRoot, 'Workspace git op');
    const insideWorkTree = (
      await tryHardenedGit(['rev-parse', '--is-inside-work-tree'], cwd, gitBin)
    )?.trim();
    if (insideWorkTree !== 'true') {
      throw new Error(`Workspace git op failed: not a git repository (${cwd}).`);
    }

    switch (payload.op) {
      case 'stage':
        return executeGitStage(cwd, payload);
      case 'unstage':
        return executeGitUnstage(cwd, payload);
      case 'revert':
        return executeGitRevert(cwd, payload);
      case 'commit':
        return executeGitCommit(cwd, payload);
      case 'branches':
        return executeGitBranches(cwd, payload);
      case 'worktree':
        return executeGitWorktree(cwd, payload);
      case 'log':
        return executeGitLog(cwd, payload);
      case 'commit-detail':
        return executeGitCommitDetail(cwd, payload);
      case 'blame':
        return executeGitBlame(cwd, payload);
    }
  };

  const handleStudioRollback = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: StudioRollbackPayload,
  ): Promise<StudioRollbackResult> => {
    if (!payload || typeof payload.filePath !== 'string') {
      throw new Error('Studio rollback failed: filePath is required.');
    }

    const cwd = resolveConfinedDirectory(payload.cwd, workspaceRoot, 'Studio rollback');
    const { resolvedPath, relativePath } = resolveConfinedPath(
      payload.filePath,
      workspaceRoot,
      cwd,
      'Studio rollback',
    );

    const sensitiveReason = sensitiveFileBlockReason(resolvedPath);
    if (sensitiveReason) {
      throw new Error(`Studio rollback blocked: ${sensitiveReason}`);
    }

    const insideWorkTree = (await tryHardenedGit(['rev-parse', '--is-inside-work-tree'], cwd, gitBin))?.trim();
    if (insideWorkTree !== 'true') {
      throw new Error(`Studio rollback failed: workspace is not a git repository (${cwd}).`);
    }

    const gitRelPath = path.relative(cwd, resolvedPath).replace(/\\/g, '/');
    if (!gitRelPath || gitRelPath.startsWith('..') || gitRelPath.startsWith('-')) {
      throw new Error(`Studio rollback blocked: invalid target path (${relativePath}).`);
    }

    const hasHead = await gitHeadExists(cwd, gitBin);
    if (hasHead) {
      const inHead = await tryHardenedGit(['cat-file', '-e', `HEAD:${gitRelPath}`], cwd, gitBin);
      if (inHead !== null) {
        await tryHardenedGit(['reset', '-q', 'HEAD', '--', gitRelPath], cwd, gitBin);
        await runHardenedGit(['checkout', 'HEAD', '--', gitRelPath], cwd, gitBin);
        return {
          ok: true,
          filePath: resolvedPath,
          restoredFrom: 'git-head',
        };
      }
    }

    const statusLine = (await tryHardenedGit(['status', '--porcelain', '--', gitRelPath], cwd, gitBin)) ?? '';
    if (statusLine.trim().length > 0) {
      if (hasHead) {
        await tryHardenedGit(['reset', '-q', 'HEAD', '--', gitRelPath], cwd, gitBin);
      } else {
        await tryHardenedGit(['rm', '--cached', '-f', '-q', '--', gitRelPath], cwd, gitBin);
      }
      await runHardenedGit(['clean', '-fd', '--', gitRelPath], cwd, gitBin);
      return {
        ok: true,
        filePath: resolvedPath,
        restoredFrom: 'removed-untracked',
      };
    }

    throw new Error(`Studio rollback failed: no git history or uncommitted changes for ${relativePath}.`);
  };

  const disposeTerminalSession = (sessionId: string): void => {
    const session = terminalSessions.get(sessionId);
    if (!session) return;
    terminalSessions.delete(sessionId);
    try {
      session.kill();
    } catch (error: unknown) {
      console.warn(`[SystemBridge] Failed to kill terminal session ${sessionId}:`, error);
    }
  };

  const handleTerminalStart = async (
    event: Electron.IpcMainInvokeEvent,
    payload: TerminalStartPayload = {},
  ): Promise<TerminalStartResult> => {
    ensurePosixPtySpawnHelper(workspaceRoot);

    const ptyModule = options?.loadPty ? options.loadPty() : loadDefaultNodePty(workspaceRoot);
    if (!ptyModule) {
      throw new Error('Real PTY unavailable: node-pty native module could not be loaded.');
    }

    const sessionId = crypto.randomUUID();
    const { command, args, name } = resolveHostShell();
    const targetCwd = resolveTerminalCwd(payload?.cwd, workspaceRoot);
    const cols = Math.max(2, Math.min(500, Math.floor(Number(payload?.cols ?? 80) || 80)));
    const rows = Math.max(2, Math.min(200, Math.floor(Number(payload?.rows ?? 24) || 24)));
    const env = getSanitizedTerminalEnv();

    let ptyProcess: NodePtyInstance;
    try {
      ptyProcess = ptyModule.spawn(command, args, {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: targetCwd,
        env,
      });
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Real PTY unavailable: failed to spawn terminal session (${detail}).`);
    }

    const sender = event.sender;
    const dataDisposable = ptyProcess.onData((data: string) => {
      if (!sender.isDestroyed()) {
        sender.send(`zavorth:terminal:data:${sessionId}`, data);
      }
    });

    const exitDisposable = ptyProcess.onExit(({ exitCode }) => {
      if (!sender.isDestroyed()) {
        sender.send(`zavorth:terminal:exit:${sessionId}`, exitCode);
      }
      dataDisposable.dispose();
      exitDisposable.dispose();
      terminalSessions.delete(sessionId);
    });

    const activeSession: ActiveTerminalSession = {
      id: sessionId,
      senderId: sender.id,
      shell: name,
      cwd: targetCwd,
      write: (data: string) => ptyProcess.write(data),
      resize: (nextCols: number, nextRows: number) => ptyProcess.resize(nextCols, nextRows),
      kill: () => {
        dataDisposable.dispose();
        exitDisposable.dispose();
        ptyProcess.kill();
      },
    };

    terminalSessions.set(sessionId, activeSession);
    sender.once('destroyed', () => {
      disposeTerminalSession(sessionId);
    });

    return {
      sessionId,
      shell: name,
      cwd: targetCwd,
    };
  };

  const handleTerminalWrite = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalWritePayload,
  ): Promise<void> => {
    if (!payload?.sessionId || typeof payload.data !== 'string') {
      throw new Error('Terminal write failed: sessionId and data are required.');
    }
    const session = terminalSessions.get(payload.sessionId);
    if (!session) {
      throw new Error(`Terminal session not found: ${payload.sessionId}`);
    }
    session.write(payload.data);
  };

  const handleTerminalResize = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalResizePayload,
  ): Promise<void> => {
    if (!payload?.sessionId) {
      throw new Error('Terminal resize failed: sessionId is required.');
    }
    const session = terminalSessions.get(payload.sessionId);
    if (!session) {
      throw new Error(`Terminal session not found: ${payload.sessionId}`);
    }
    const cols = Math.max(2, Math.min(500, Math.floor(Number(payload.cols) || 80)));
    const rows = Math.max(2, Math.min(200, Math.floor(Number(payload.rows) || 24)));
    session.resize(cols, rows);
  };

  const handleTerminalClose = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalClosePayload,
  ): Promise<void> => {
    if (!payload?.sessionId) {
      return;
    }
    disposeTerminalSession(payload.sessionId);
  };

  const handleTerminalExecute = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalExecutePayload,
  ): Promise<TerminalExecuteResult> => {
    const startTime = Date.now();
    const targetCwd = payload.cwd && fs.existsSync(payload.cwd) ? payload.cwd : workspaceRoot;

    return new Promise((resolve) => {
      exec(
        payload.command,
        {
          cwd: targetCwd,
          env: { ...process.env, LANG: 'en_US.UTF-8' },
          timeout: 30000,
          maxBuffer: 2 * 1024 * 1024,
        },
        (error, stdout, stderr) => {
          const durationMs = Date.now() - startTime;
          const exitCode = error && typeof error.code === 'number' ? error.code : error ? 1 : 0;
          resolve({
            exitCode,
            stdout: stdout.toString(),
            stderr: stderr.toString() || (error ? error.message : ''),
            durationMs,
          });
        },
      );
    });
  };

  const handleGetRuntimeState = async (
    _event: Electron.IpcMainInvokeEvent,
    _payload: { sessionKey?: string },
  ): Promise<RuntimeStateSnapshotPayload | null> => {
    return null;
  };

  const handleSetModel = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: SetModelPayload,
  ): Promise<boolean> => {
    const client = getGatewayClient();
    if (!client) return false;
    try {
      await client.patchSession({
        sessionId: payload.sessionKey,
        modelProfile: `${payload.modelId} --provider ${payload.providerId}`,
      });
      return true;
    } catch (err: unknown) {
      console.error('Failed to set the model on the gateway:', err);
      return false;
    }
  };

  const handleSetEffort = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: SetEffortPayload,
  ): Promise<boolean> => {
    const client = getGatewayClient();
    if (!client) return false;
    try {
      await client.setRuntimeConfig({
        key: 'reasoning',
        value: payload.level,
      });
      return true;
    } catch (err: unknown) {
      console.error('Failed to set the effort level on the gateway:', err);
      return false;
    }
  };

  const handleSetWorkspace = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: SetWorkspacePayload,
  ): Promise<boolean> => {
    const client = getGatewayClient();
    if (!client) return false;
    const workspacePath =
      payload.workspacePath ??
      loadSavedProjects(workspaceRoot).find((p) => p.id === payload.workspaceId)?.path;
    if (!workspacePath) return false;
    try {
      await client.patchSession({
        sessionId: payload.sessionKey,
        workspaceHint: workspacePath,
      });
      return true;
    } catch (err: unknown) {
      console.error('Failed to set the workspace on the gateway:', err);
      return false;
    }
  };

  const handleSetPermission = async (
    _event: Electron.IpcMainInvokeEvent,
    _payload: SetPermissionPayload,
  ): Promise<boolean> => {
    return false;
  };

  const handleDispatchPrompt = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: GatewayPromptDispatchPayload,
  ): Promise<{ ok: boolean }> => {
    try {
      const client = getGatewayClient();
      if (!client) throw new Error('Gateway client not initialized');
      await client.submitPrompt({ sessionId: payload.sessionId, message: payload.prompt });
      return { ok: true };
    } catch (err: unknown) {
      console.error('Failed to dispatch prompt to gateway:', err);
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.AGENT_STREAM_EVENT, {
          sessionId: payload.sessionId,
          type: 'error',
          content: err instanceof Error ? err.message : String(err),
        });
      }
      return { ok: false };
    }
  };

  const handleCancelPrompt = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { sessionId: string },
  ): Promise<boolean> => {
    const client = getGatewayClient();
    if (!client) return false;
    try {
      await client.interruptSession({ sessionId: payload.sessionId });
      return true;
    } catch (err: unknown) {
      console.error('Failed to interrupt the session on the gateway:', err);
      return false;
    }
  };

  const handleGetGatewayStatus = async (): Promise<GatewayStatusPayload> => {
    const client = getGatewayClient();
    const profile = getActiveGatewayConnection();
    const metadata = getGatewayConnectionMetadata();
    if (!client || !profile) {
      return {
        connected: false,
        url: '',
        activePort: 0,
        mode: 'disconnected',
        deviceId: metadata?.deviceId ?? null,
        profileName: profile?.id ?? 'default',
      };
    }

    const connected = client.state === 'connected';
    let activePort = 0;
    try {
      activePort = Number(new URL(profile.url).port) || 0;
    } catch (error: unknown) {
      console.warn('[SystemBridge] Active gateway URL has no valid port:', error);
    }
    let serverVersion: string | undefined;
    if (connected) {
      try {
        const ready = await Promise.race([
          client.waitUntilReady(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 150)),
        ]);
        if (typeof ready?.capabilities?.protocolVersion === 'string' && ready.capabilities.protocolVersion) {
          serverVersion = ready.capabilities.protocolVersion;
        }
      } catch (error: unknown) {
        console.warn('[SystemBridge] Gateway readiness details were unavailable:', error);
      }
    }
    return {
      connected,
      url: connected ? profile.url : '',
      activePort,
      mode: connected ? 'live-gateway' : 'disconnected',
      deviceId: metadata?.deviceId ?? null,
      profileName: profile.id,
      ...(serverVersion ? { serverVersion } : {}),
    };
  };

  const handleListGatewaySessions = async (): Promise<readonly GatewaySessionSummary[]> => {
    try {
      const client = getGatewayClient();
      if (!client) return [];
      const result = await client.listSessions({});
      return result.sessions.map((s): GatewaySessionSummary => ({
        key: s.id,
        title: s.title,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        running: s.status === 'active',
        model: s.modelProfile ?? undefined,
        permissionMode: undefined,
        thinkingLevel: undefined,
      }));
    } catch (err: unknown) {
      console.error('Failed to list the gateway sessions:', err);
      return [];
    }
  };

  const handleCreateGatewaySession = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: GatewaySessionCreatePayload,
  ): Promise<{ key: string }> => {
    const client = getGatewayClient();
    if (!client) throw new Error('Gateway client not initialized');
    const result = await client.createSession({ title: payload.title, kind: 'chat' });
    return { key: result.sessionId };
  };

  async function cronBaseUrl(): Promise<string> {
    const profile = getActiveGatewayConnection() ?? resolveGatewayConnectionProfile();
    return gatewayHttpBaseUrl(profile);
  }

  async function gatewayFetch<T>(endpointPath: string, init?: RequestInit): Promise<T> {
    const profile = getActiveGatewayConnection() ?? resolveGatewayConnectionProfile();
    const base = gatewayHttpBaseUrl(profile);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (profile.token) {
      headers['Authorization'] = `Bearer ${profile.token}`;
    }
    const res = await fetch(`${base}${endpointPath}`, {
      ...init,
      headers: {
        ...headers,
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Gateway API ${endpointPath} failed (${res.status}): ${body}`);
    }
    return (await res.json()) as T;
  }

  async function cronFetch<T>(endpointPath: string, init?: RequestInit): Promise<T> {
    return gatewayFetch<T>(endpointPath, init);
  }

  const handleMarketplaceListPlugins = async (): Promise<readonly MarketplaceItemPayload[]> => {
    try {
      const data = await gatewayFetch<{
        plugins?: Array<{
          id: string;
          name: string;
          description: string;
          installed?: boolean;
          enabled?: boolean;
          author?: string;
          tags?: string[];
        }>;
        mcpServers?: Array<{
          name: string;
          command?: string;
          enabled?: boolean;
          connected?: boolean;
          description?: string;
        }>;
      }>('/api/marketplace/plugins');
      const items: MarketplaceItemPayload[] = [];
      for (const p of data.plugins || []) {
        items.push({
          id: p.id,
          name: p.name,
          description: p.description,
          installed: Boolean(p.installed && p.enabled !== false),
          author: p.author || 'Zavorth',
          section: 'infrastructure',
          brandIcon: p.id,
          capabilities: Array.isArray(p.tags) ? p.tags : ['Plugin'],
          category: 'plugins',
        });
      }
      for (const m of data.mcpServers || []) {
        items.push({
          id: m.name,
          name: m.name,
          description: m.description || `MCP Server (${m.command || 'stdio'})`,
          installed: Boolean(m.enabled ?? m.connected ?? true),
          author: 'MCP',
          section: 'infrastructure',
          brandIcon: m.name,
          capabilities: ['MCP', 'Bridge'],
          category: 'plugins',
        });
      }
      return items;
    } catch (error: unknown) {
      console.warn('[SystemBridge] Marketplace plugin listing unavailable:', error);
      return [];
    }
  };

  const handleMarketplaceTogglePlugin = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceTogglePayload,
  ): Promise<MarketplaceOperationResult> => {
    try {
      await gatewayFetch('/api/marketplace/plugins/toggle', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleMarketplaceListSkills = async (): Promise<readonly MarketplaceItemPayload[]> => {
    try {
      const data = await gatewayFetch<{
        entries?: Array<{
          id: string;
          name: string;
          displayName?: string | null;
          description?: string;
          sourceLabel?: string | null;
          bundleTags?: string[];
        }>;
        disabledSkills?: string[];
      }>('/api/marketplace/skills');
      const disabled = new Set(data.disabledSkills || []);
      return (data.entries || []).map((entry): MarketplaceItemPayload => ({
        id: entry.id,
        name: entry.displayName || entry.name,
        description: entry.description || '',
        installed: !disabled.has(entry.id) && !disabled.has(entry.name),
        author: entry.sourceLabel || 'Zavorth',
        section: 'core',
        brandIcon: entry.name,
        capabilities:
          Array.isArray(entry.bundleTags) && entry.bundleTags.length > 0
            ? entry.bundleTags
            : ['Skill'],
        category: 'skills',
      }));
    } catch (error: unknown) {
      console.warn('[SystemBridge] Marketplace skill listing unavailable:', error);
      return [];
    }
  };

  const handleMarketplaceToggleSkill = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceTogglePayload,
  ): Promise<MarketplaceOperationResult> => {
    try {
      await gatewayFetch('/api/marketplace/skills/toggle', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleMarketplaceAddCustom = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceAddCustomPayload,
  ): Promise<MarketplaceOperationResult> => {
    try {
      await gatewayFetch('/api/marketplace/custom', {
        method: 'POST',
        body: JSON.stringify({
          name: payload.name,
          description: payload.description,
          kind: payload.type === 'skill' ? 'skill' : 'plugin',
          commandOrSource: payload.command,
        }),
      });
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleMarketplaceListToolPermissions = async (): Promise<MarketplaceToolPermissionsMap> => {
    try {
      const data = await gatewayFetch<{ permissions?: MarketplaceToolPermissionsMap }>(
        '/api/marketplace/tool-permissions',
      );
      return data.permissions || {};
    } catch (error: unknown) {
      console.warn('[SystemBridge] Marketplace tool permissions unavailable:', error);
      return {};
    }
  };

  const handleMarketplaceSetToolPermission = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceToolPermissionPayload,
  ): Promise<MarketplaceOperationResult> => {
    try {
      await gatewayFetch('/api/marketplace/tool-permissions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleProvidersSync = async (): Promise<readonly HarnessProviderSummary[]> => {
    try {
      const envelope = await gatewayFetch<{
        data?: { providers?: HarnessProviderSummary[] };
        providers?: HarnessProviderSummary[];
      }>('/api/v1/providers');
      const list = envelope?.data?.providers || envelope?.providers || [];
      if (Array.isArray(list) && list.length > 0) {
        return list;
      }
    } catch (error: unknown) {
      console.warn('[SystemBridge] /api/v1/providers unavailable; falling back to /api/config:', error);
    }
    try {
      const cfg = await gatewayFetch<{
        providers?: Record<
          string,
          { enabled?: boolean; baseUrl?: string; model?: string; models?: string[]; apiKey?: string }
        >;
      }>('/api/config');
      if (!cfg?.providers || typeof cfg.providers !== 'object') return [];
      return Object.entries(cfg.providers).map(([id, entry]) => ({
        id,
        enabled: entry?.enabled !== false,
        hasCredential: Boolean(entry?.apiKey && String(entry.apiKey).trim().length > 0),
        baseUrl: entry?.baseUrl,
        defaultModel: entry?.model,
        models: Array.isArray(entry?.models) ? entry.models : undefined,
      }));
    } catch (error: unknown) {
      console.warn('[SystemBridge] /api/config providers unavailable:', error);
      return [];
    }
  };

  const handleProvidersSave = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: HarnessProviderSavePayload,
  ): Promise<MarketplaceOperationResult> => {
    try {
      const cfg: Record<string, unknown> = await gatewayFetch<Record<string, unknown>>(
        '/api/config',
      ).catch((): Record<string, unknown> => ({}));
      const rawProviders = cfg['providers'];
      const currentProviders: Record<string, Record<string, unknown>> =
        rawProviders && typeof rawProviders === 'object' && !Array.isArray(rawProviders)
          ? { ...(rawProviders as Record<string, Record<string, unknown>>) }
          : {};
      const prevEntry = currentProviders[payload.id] || {};
      currentProviders[payload.id] = {
        ...prevEntry,
        name: payload.name ?? prevEntry.name,
        type: payload.type ?? prevEntry.type,
        enabled: payload.enabled,
        baseUrl: payload.baseUrl ?? prevEntry.baseUrl,
        model: payload.defaultModel ?? prevEntry.model,
        models: payload.models ?? prevEntry.models,
        isCustom: payload.isCustom ?? prevEntry.isCustom,
        ...(payload.apiKey && payload.apiKey.trim().length > 0
          ? { apiKey: payload.apiKey.trim() }
          : {}),
      };
      await gatewayFetch('/api/config', {
        method: 'PUT',
        body: JSON.stringify({ config: { ...cfg, providers: currentProviders } }),
      });

      if (payload.apiKey && payload.apiKey.trim().length > 0) {
        const controlBase = (process.env.ZAVORTH_CONTROL_URL || (await cronBaseUrl())).replace(
          /\/+$/,
          '',
        );
        const profile = getActiveGatewayConnection() ?? resolveGatewayConnectionProfile();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (profile.token) headers['Authorization'] = `Bearer ${profile.token}`;
        await fetch(
          `${controlBase}/api/v2/providers/${encodeURIComponent(payload.id)}/credentials`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({ apiKey: payload.apiKey.trim(), baseUrl: payload.baseUrl }),
          },
        ).catch((credErr: unknown) => {
          console.warn('[SystemBridge] Provider credential mirror failed:', credErr);
        });
      }

      if (payload.enabled && payload.defaultModel) {
        await gatewayFetch('/api/model/set', {
          method: 'POST',
          body: JSON.stringify({ provider: payload.id, model: payload.defaultModel }),
        }).catch((modelErr: unknown) => {
          console.warn('[SystemBridge] Default model activation failed:', modelErr);
        });
      }
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleProvidersDelete = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { id: string },
  ): Promise<MarketplaceOperationResult> => {
    try {
      const cfg: Record<string, unknown> = await gatewayFetch<Record<string, unknown>>(
        '/api/config',
      ).catch((): Record<string, unknown> => ({}));
      const rawProviders = cfg['providers'];
      const currentProviders: Record<string, unknown> =
        rawProviders && typeof rawProviders === 'object' && !Array.isArray(rawProviders)
          ? { ...(rawProviders as Record<string, unknown>) }
          : {};
      delete currentProviders[payload.id];
      await gatewayFetch('/api/config', {
        method: 'PUT',
        body: JSON.stringify({ config: { ...cfg, providers: currentProviders } }),
      });
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleProvidersTest = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { id: string; baseUrl?: string; apiKey?: string; defaultModel?: string },
  ): Promise<HarnessProviderTestResult> => {
    const start = Date.now();
    try {
      const res = await gatewayFetch<{
        data?: { ok?: boolean; latencyMs?: number; error?: string };
        ok?: boolean;
        latencyMs?: number;
        error?: string;
      }>(`/api/v1/providers/${encodeURIComponent(payload.id)}/test`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const inner = res?.data ?? res;
      return {
        ok: inner?.ok !== false,
        latencyMs: typeof inner?.latencyMs === 'number' ? inner.latencyMs : Date.now() - start,
        error: inner?.error,
      };
    } catch {
      if (payload.baseUrl && /^https?:\/\//i.test(payload.baseUrl)) {
        try {
          const probe = await fetch(payload.baseUrl, {
            method: 'HEAD',
            signal: AbortSignal.timeout(3000),
          });
          return { ok: probe.status < 500, latencyMs: Date.now() - start };
        } catch (probeErr: unknown) {
          return {
            ok: false,
            latencyMs: Date.now() - start,
            error: probeErr instanceof Error ? probeErr.message : String(probeErr),
          };
        }
      }
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: 'Harness test endpoint unreachable',
      };
    }
  };

  const handleCronListJobs = async (): Promise<readonly CronJob[]> =>
    cronFetch<CronJob[]>('/api/cron/jobs');

  const handleCronGetJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string },
  ): Promise<CronJob> => cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}`);

  const handleCronCreateJob = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: CronJobCreatePayload,
  ): Promise<CronJob> =>
    cronFetch<CronJob>('/api/cron/jobs', { method: 'POST', body: JSON.stringify(payload) });

  const handleCronUpdateJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId, updates }: { jobId: string; updates: CronJobUpdates },
  ): Promise<CronJob> =>
    cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}`, {
      method: 'PUT',
      body: JSON.stringify({ updates }),
    });

  const handleCronPauseJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string },
  ): Promise<CronJob> =>
    cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/pause`, { method: 'POST' });

  const handleCronResumeJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string },
  ): Promise<CronJob> =>
    cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/resume`, { method: 'POST' });

  const handleCronTriggerJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string },
  ): Promise<CronJob> =>
    cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/trigger`, { method: 'POST' });

  const handleCronDeleteJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string },
  ): Promise<{ ok: boolean }> =>
    cronFetch<{ ok: boolean }>(`/api/cron/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
    });

  const handleCronDeliveryTargets = async (): Promise<readonly CronDeliveryTarget[]> => {
    const { targets } = await cronFetch<{ targets: CronDeliveryTarget[] }>(
      '/api/cron/delivery-targets',
    );
    return targets ?? [];
  };

  const handleCronBudget = async (): Promise<CronBudgetOverview> =>
    cronFetch<CronBudgetOverview>('/api/cron/budget');

  const probeScreenCaptureSources = async (): Promise<{ available: boolean; count: number }> => {
    if (!desktopCapturer || typeof desktopCapturer.getSources !== 'function') {
      return { available: false, count: 0 };
    }
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } });
      return { available: Array.isArray(sources) && sources.length > 0, count: sources.length };
    } catch {
      return { available: false, count: 0 };
    }
  };

  const handleComputerUseStatus = async (): Promise<ComputerUseHostStatus> => {
    const platform = process.platform;
    const platformSupported = platform === 'darwin' || platform === 'win32' || platform === 'linux';
    const capture = await probeScreenCaptureSources();

    if (platform === 'darwin' && systemPreferences) {
      const accessibilityOk =
        typeof systemPreferences.isTrustedAccessibilityClient === 'function'
          ? systemPreferences.isTrustedAccessibilityClient(false)
          : false;
      const mediaStatus =
        typeof systemPreferences.getMediaAccessStatus === 'function'
          ? systemPreferences.getMediaAccessStatus('screen')
          : 'unknown';
      const screenAccessStatus: ComputerUseHostStatus['screenAccessStatus'] =
        mediaStatus === 'granted' || mediaStatus === 'denied' || mediaStatus === 'restricted'
          ? mediaStatus
          : 'unknown';
      return {
        platform: PLATFORM_NAMES[platform] ?? 'Other',
        platformSupported,
        screenCaptureAvailable: capture.available,
        accessibilityStatus: accessibilityOk ? 'granted' : 'denied',
        screenAccessStatus,
        ready: accessibilityOk && screenAccessStatus === 'granted' && capture.available,
      };
    }

    return {
      platform: PLATFORM_NAMES[platform] ?? 'Other',
      platformSupported,
      screenCaptureAvailable: capture.available,
      accessibilityStatus: 'not-required',
      screenAccessStatus: capture.available ? 'granted' : 'denied',
      ready: platformSupported && capture.available,
    };
  };

  const handleComputerUseGrant = async (): Promise<ComputerUseHostStatus> => {
    if (process.platform === 'darwin' && systemPreferences) {
      if (typeof systemPreferences.isTrustedAccessibilityClient === 'function') {
        systemPreferences.isTrustedAccessibilityClient(true);
      }
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture').catch((error: unknown) => {
        console.warn('[SystemBridge] Failed to open macOS screen-capture settings:', error);
      });
    } else if (process.platform === 'win32') {
      const current = await handleComputerUseStatus();
      if (!current.ready) {
        await shell.openExternal('ms-settings:privacy').catch((error: unknown) => {
        console.warn('[SystemBridge] Failed to open Windows privacy settings:', error);
      });
      }
    }
    return handleComputerUseStatus();
  };

  const handleListTerminalBackends = async (): Promise<TerminalBackendsHostResponse> => {
    const prefs = loadHostPreferences();
    const detected = await detectTerminalBackends(prefs.terminalBackend);
    if (detected.active !== prefs.terminalBackend) {
      saveHostPreferences({ ...prefs, terminalBackend: detected.active });
    }
    return detected;
  };

  const handleSelectTerminalBackend = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { backend?: string },
  ): Promise<TerminalBackendsHostResponse> => {
    const requested = typeof payload?.backend === 'string' ? payload.backend.trim() : '';
    const prefs = loadHostPreferences();
    const detected = await detectTerminalBackends(requested || prefs.terminalBackend);
    saveHostPreferences({ ...prefs, terminalBackend: detected.active });
    return detected;
  };

  const toHostRuntimePreferences = (prefs: DesktopHostPreferences): HostRuntimePreferences => ({
    repoScanEnabled: prefs.repoScanEnabled,
    fileReadMaxChars: prefs.fileReadMaxChars,
    allowPrivateUrls: prefs.allowPrivateUrls,
    useRealProfile: prefs.useRealProfile,
    isolationMode: prefs.isolationMode,
    persistentShell: prefs.persistentShell,
    redactSecrets: prefs.redactSecrets,
  });

  const handleHostPrefsGet = async (): Promise<HostRuntimePreferences> => {
    return toHostRuntimePreferences(loadHostPreferences());
  };

  const handleHostPrefsSet = async (
    _event: Electron.IpcMainInvokeEvent,
    patch: Partial<HostRuntimePreferences>,
  ): Promise<HostRuntimePreferences> => {
    const prefs = loadHostPreferences();
    const nextIsolation =
      typeof patch?.isolationMode === 'string' && VALID_ISOLATION_MODES.has(patch.isolationMode as ExecutionIsolationMode)
        ? (patch.isolationMode as ExecutionIsolationMode)
        : prefs.isolationMode;

    if (nextIsolation === 'docker') {
      const dockerBin = await probeExecutable(process.platform === 'win32' ? 'docker.exe' : 'docker');
      if (!dockerBin) {
        throw new Error('isolation.docker_unavailable');
      }
    } else if (nextIsolation === 'wsl') {
      const wslBin = await probeExecutable(process.platform === 'win32' ? 'wsl.exe' : 'wsl');
      if (!wslBin) {
        throw new Error('isolation.wsl_unavailable');
      }
    }

    const nextPrefs: DesktopHostPreferences = {
      ...prefs,
      repoScanEnabled: typeof patch?.repoScanEnabled === 'boolean' ? patch.repoScanEnabled : prefs.repoScanEnabled,
      fileReadMaxChars:
        typeof patch?.fileReadMaxChars === 'number' && Number.isFinite(patch.fileReadMaxChars)
          ? Math.max(1_000, Math.min(2_000_000, Math.floor(patch.fileReadMaxChars)))
          : prefs.fileReadMaxChars,
      allowPrivateUrls: typeof patch?.allowPrivateUrls === 'boolean' ? patch.allowPrivateUrls : prefs.allowPrivateUrls,
      useRealProfile: typeof patch?.useRealProfile === 'boolean' ? patch.useRealProfile : prefs.useRealProfile,
      isolationMode: nextIsolation,
      persistentShell: typeof patch?.persistentShell === 'boolean' ? patch.persistentShell : prefs.persistentShell,
      redactSecrets: typeof patch?.redactSecrets === 'boolean' ? patch.redactSecrets : prefs.redactSecrets,
    };
    saveHostPreferences(nextPrefs);
    return toHostRuntimePreferences(nextPrefs);
  };

  const backendPool: BackendPoolManager<ManagedPoolProcess> = createBackendPoolManager<ManagedPoolProcess>({
    initialLimits: loadHostPreferences().poolLimits,
    keepaliveFreshMs: readPoolKeepaliveFreshMsFromEnv(process.env),
    stopChild: stopManagedPoolProcess,
    waitForExit: waitForManagedPoolProcessExit,
    onLimitsPersist: (limits) => {
      const prefs = loadHostPreferences();
      saveHostPreferences({ ...prefs, poolLimits: limits });
    },
    onLog: (msg) => {
      console.info(`[BackendPoolManager] ${msg}`);
    },
  });

  const ptyBridge = registerTerminalPtyBridge({
    mainWindow,
    workspaceRoot,
    backendPool,
    getPoolLimits: () => loadHostPreferences().poolLimits,
    getExecutionPreferences: () => {
      const prefs = loadHostPreferences();
      return {
        terminalBackend: prefs.terminalBackend,
        isolationMode: prefs.isolationMode,
        persistentShell: prefs.persistentShell,
      };
    },
    resolveBackend: async (preferred: string) => {
      const report = await detectTerminalBackends(preferred);
      return report.backends.find((b) => b.active) ?? report.backends[0];
    },
    probeExecutable,
  });
  // Keep the official PTY lifecycle handlers authoritative while retaining
  // TerminalPtyBridge's terminal pool-status channel and shared backend pool.
  for (const channel of [
    IPC_CHANNELS.TERMINAL_START,
    IPC_CHANNELS.TERMINAL_WRITE,
    IPC_CHANNELS.TERMINAL_RESIZE,
    IPC_CHANNELS.TERMINAL_CLOSE,
  ]) {
    ipcMain.removeHandler(channel);
  }

  const handlePoolLimitsGet = async (): Promise<PoolLimitsConfig> => {
    const prefs = loadHostPreferences();
    return prefs.poolLimits;
  };

  const handlePoolStatus = (): ProfileBackendPoolStatus => {
    return backendPool.getStatus();
  };

  const handlePoolLimitsSet = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: Partial<PoolLimitsConfig>,
  ): Promise<PoolLimitsConfig> => {
    const prefs = loadHostPreferences();
    const nextLimits: PoolLimitsConfig = clampPoolLimits(payload ?? {}, prefs.poolLimits);
    saveHostPreferences({ ...prefs, poolLimits: nextLimits });
    backendPool.setLimits(nextLimits);
    ptyBridge.updatePoolLimits(nextLimits);
    await backendPool.evictLru();
    const client = getGatewayClient();
    if (client) {
      await Promise.all([
        client.setRuntimeConfig({ key: 'poolMaxBackends', value: String(nextLimits.maxBackends) }),
        client.setRuntimeConfig({ key: 'poolIdleMs', value: String(nextLimits.idleMs) }),
      ]).catch((err: unknown) => {
        console.warn('Gateway did not accept pool limits override, persisted locally:', err);
      });
    }
    return nextLimits;
  };

  const handleScreenshotStatus = async (): Promise<ScreenshotHostStatus> => {
    const prefs = loadHostPreferences();
    const capture = await probeScreenCaptureSources();
    const state: ScreenshotHostStatus['state'] =
      process.platform === 'darwin' &&
      systemPreferences &&
      typeof systemPreferences.getMediaAccessStatus === 'function' &&
      systemPreferences.getMediaAccessStatus('screen') !== 'granted'
        ? 'screen-permission'
        : capture.available
          ? 'ready'
          : 'unavailable';
    return {
      enabled: prefs.screenshotsEnabled && state === 'ready',
      state,
      sourcesCount: capture.count,
    };
  };

  const handleScreenshotSet = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { enabled?: boolean },
  ): Promise<ScreenshotHostStatus> => {
    const prefs = loadHostPreferences();
    saveHostPreferences({
      ...prefs,
      screenshotsEnabled: Boolean(payload?.enabled),
    });
    return handleScreenshotStatus();
  };

  const quickEntryRegistrationCandidates = new Set<string>();
  const isQuickEntryRegistered = (shortcut: string): boolean => {
    quickEntryRegistrationCandidates.add(shortcut);
    const registered = globalShortcut.isRegistered(shortcut);
    if (!registered) quickEntryRegistrationCandidates.delete(shortcut);
    return registered;
  };
  const quickEntryPort: QuickEntryShortcutPort | null =
    globalShortcut
    && typeof globalShortcut.register === 'function'
    && typeof globalShortcut.unregister === 'function'
    && typeof globalShortcut.isRegistered === 'function'
      ? {
          register: (shortcut, onActivate) => globalShortcut.register(shortcut, onActivate),
          unregister: (shortcut) => globalShortcut.unregister(shortcut),
          isRegistered: isQuickEntryRegistered,
        }
      : null;
  const activateQuickEntry = () => {
    if (options?.onActivateQuickEntry) {
      options.onActivateQuickEntry();
      return;
    }
    if (mainWindow.isDestroyed()) return;
    if (!mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_ACTIVATED);
    }
  };
  const handleQuickEntryStatus = async (): Promise<QuickEntryHostStatus> => {
    const prefs = loadHostPreferences();
    return getQuickEntryShortcutStatus({
      enabled: prefs.quickEntryEnabled,
      shortcut: prefs.quickEntryShortcut,
    }, quickEntryPort);
  };
  const handleQuickEntrySet = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { enabled?: boolean; shortcut?: string },
  ): Promise<QuickEntryHostStatus> => {
    const prefs = loadHostPreferences();
    return applyQuickEntryShortcutUpdate({
      current: { enabled: prefs.quickEntryEnabled, shortcut: prefs.quickEntryShortcut },
      update: payload,
      port: quickEntryPort,
      onActivate: activateQuickEntry,
      persist: (next) => saveHostPreferences({
        ...prefs,
        quickEntryEnabled: next.enabled,
        quickEntryShortcut: next.shortcut,
      }),
    });
  };

  const handleUninstallSummary = async (): Promise<UninstallHostSummary> => {
    const cliPath = await probeExecutable('zavorth');
    const agentInstalled = Boolean(cliPath) || fs.existsSync(ZAVORTH_CONFIG_DIR);
    return {
      available: true,
      agentInstalled,
    };
  };

  const handleUpdatesStatus = async (): Promise<ManagedUpdateHostStatus> => {
    return {
      supported: Boolean(app?.isPackaged),
      currentVersion: app?.getVersion?.() ?? '0.0.0',
      channel: process.env.ZAVORTH_UPDATE_CHANNEL?.trim() || 'stable',
    };
  };

  const handleProbePluginRepo = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { identifier?: string },
  ): Promise<PluginRepoProbeResult> => {
    const identifier = typeof payload?.identifier === 'string' ? payload.identifier.trim() : '';
    if (!identifier) {
      return {
        ok: false,
        identifier: '',
        hasAgentManifest: false,
        hasDesktopEntry: false,
        errorCode: 'marketplace.invalid_identifier',
      };
    }

    if (fs.existsSync(identifier)) {
      const hasAgentManifest =
        fs.existsSync(path.join(identifier, 'zavorth.plugin.json')) ||
        fs.existsSync(path.join(identifier, 'manifest.json'));
      const hasDesktopEntry =
        fs.existsSync(path.join(identifier, 'package.json')) ||
        fs.existsSync(path.join(identifier, 'index.js')) ||
        fs.existsSync(path.join(identifier, 'index.ts'));
      return {
        ok: hasAgentManifest || hasDesktopEntry,
        identifier,
        hasAgentManifest,
        hasDesktopEntry,
        ...(hasAgentManifest || hasDesktopEntry ? {} : { errorCode: 'marketplace.manifest_missing' }),
      };
    }

    const cleanRepo = identifier.replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
    if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(cleanRepo)) {
      return {
        ok: false,
        identifier,
        hasAgentManifest: false,
        hasDesktopEntry: false,
        errorCode: 'marketplace.invalid_identifier',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    if (typeof (timer as { unref?: () => void }).unref === 'function') {
      timer.unref();
    }
    try {
      const response = await fetch(`https://api.github.com/repos/${cleanRepo}/contents`, {
        signal: controller.signal,
        headers: { Accept: 'application/vnd.github.v3+json', 'User-Agent': 'zavorth-desktop' },
      });
      if (!response.ok) {
        return {
          ok: false,
          identifier: cleanRepo,
          hasAgentManifest: false,
          hasDesktopEntry: false,
          errorCode: response.status === 404 ? 'marketplace.repo_not_found' : 'marketplace.probe_failed',
        };
      }
      const entries = (await response.json()) as Array<{ name?: string }>;
      const names = new Set(entries.map((entry) => entry.name ?? ''));
      const hasAgentManifest = names.has('zavorth.plugin.json') || names.has('manifest.json');
      const hasDesktopEntry = names.has('package.json') || names.has('index.js') || names.has('src');
      return {
        ok: hasAgentManifest || hasDesktopEntry,
        identifier: cleanRepo,
        hasAgentManifest,
        hasDesktopEntry,
        ...(hasAgentManifest || hasDesktopEntry ? {} : { errorCode: 'marketplace.manifest_missing' }),
      };
    } catch {
      return {
        ok: false,
        identifier: cleanRepo,
        hasAgentManifest: false,
        hasDesktopEntry: false,
        errorCode: 'marketplace.probe_failed',
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const handleCaptureScreen = async (): Promise<ScreenCaptureResult> => {
    const prefs = loadHostPreferences();
    if (prefs.screenshotsEnabled === false) {
      return { ok: false, errorCode: 'capture.disabled' };
    }
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1280, height: 720 },
      });
      const primary = sources[0];
      if (!primary || primary.thumbnail.isEmpty()) {
        return { ok: false, errorCode: 'capture.no_source' };
      }
      const pngBuffer = primary.thumbnail.toPNG();
      return {
        ok: true,
        thumbnailDataUrl: primary.thumbnail.toDataURL(),
        byteSize: pngBuffer.byteLength,
      };
    } catch {
      return { ok: false, errorCode: 'capture.failed' };
    }
  };

  const initialQuickEntryPrefs = loadHostPreferences();
  const initialQuickEntryStatus = applyQuickEntryShortcutUpdate({
    current: {
      enabled: initialQuickEntryPrefs.quickEntryEnabled,
      shortcut: initialQuickEntryPrefs.quickEntryShortcut,
    },
    update: {},
    port: quickEntryPort,
    onActivate: activateQuickEntry,
    persist: (next) => saveHostPreferences({
      ...initialQuickEntryPrefs,
      quickEntryEnabled: next.enabled,
      quickEntryShortcut: next.shortcut,
    }),
  });
  if (initialQuickEntryStatus.errorCode) {
    console.warn('Failed to restore quick-entry global shortcut:', initialQuickEntryStatus.errorCode);
  }

  // Keep the official PTY lifecycle handlers authoritative while retaining
  // TerminalPtyBridge's terminal pool-status channel and shared backend pool.
  ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_START);
  ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_WRITE);
  ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_RESIZE);
  ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_CLOSE);

  registerHandler(IPC_CHANNELS.SYSTEM_GET_INFO, handleGetInfo);
  registerHandler(IPC_CHANNELS.WINDOW_SET_TITLE_BAR_OVERLAY, handleSetTitleBarOverlay);
  registerHandler(IPC_CHANNELS.WINDOW_SET_MATERIAL, handleSetWindowMaterial);
  registerHandler(IPC_CHANNELS.WINDOW_SET_ACTIVE_TASKS, handleSetActiveTasks);
  registerHandler(IPC_CHANNELS.NOTIFY_SHOW, handleShowNotification);
  registerHandler(IPC_CHANNELS.AGENT_DISPATCH_PROMPT, handleDispatchPrompt);
  registerHandler(IPC_CHANNELS.GATEWAY_CANCEL_PROMPT, handleCancelPrompt);
  registerHandler(IPC_CHANNELS.GATEWAY_GET_STATUS, handleGetGatewayStatus);
  registerHandler(IPC_CHANNELS.DEVSERVER_LIST, handleDevServerList);
  registerHandler(IPC_CHANNELS.SESSION_GATEWAY_LIST, handleListGatewaySessions);
  registerHandler(IPC_CHANNELS.SESSION_GATEWAY_CREATE, handleCreateGatewaySession);
  registerHandler(IPC_CHANNELS.WORKSPACE_LIST_PROJECTS, handleListProjects);
  registerHandler(IPC_CHANNELS.WORKSPACE_OPEN_DIALOG, handleOpenDialog);
  registerHandler(IPC_CHANNELS.WORKSPACE_ADD_PROJECT, handleAddProject);
  registerHandler(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT, handleDeleteProject);
  registerHandler(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER, handleOpenExplorer);
  registerHandler(IPC_CHANNELS.WORKSPACE_READ_TREE, handleWorkspaceReadTree);
  registerHandler(IPC_CHANNELS.WORKSPACE_READ_FILE, handleWorkspaceReadFile);
  registerHandler(IPC_CHANNELS.WORKSPACE_WRITE_FILE, handleWorkspaceWriteFile);
  registerHandler(IPC_CHANNELS.WORKSPACE_SEARCH_CONTENT, handleWorkspaceSearchContent);
  registerHandler(IPC_CHANNELS.WORKSPACE_GET_DIFF, handleWorkspaceGetDiff);
  registerHandler(IPC_CHANNELS.WORKSPACE_GIT_OP, handleWorkspaceGitOp);
  registerHandler(IPC_CHANNELS.STUDIO_ROLLBACK, handleStudioRollback);
  registerHandler(IPC_CHANNELS.RUNTIME_GET_STATE, handleGetRuntimeState);
  registerHandler(IPC_CHANNELS.RUNTIME_SET_MODEL, handleSetModel);
  registerHandler(IPC_CHANNELS.RUNTIME_SET_EFFORT, handleSetEffort);
  registerHandler(IPC_CHANNELS.RUNTIME_SET_WORKSPACE, handleSetWorkspace);
  registerHandler(IPC_CHANNELS.RUNTIME_SET_PERMISSION, handleSetPermission);
  registerHandler(IPC_CHANNELS.TERMINAL_EXECUTE, handleTerminalExecute);
  registerHandler(IPC_CHANNELS.TERMINAL_START, handleTerminalStart);
  registerHandler(IPC_CHANNELS.TERMINAL_WRITE, handleTerminalWrite);
  registerHandler(IPC_CHANNELS.TERMINAL_RESIZE, handleTerminalResize);
  registerHandler(IPC_CHANNELS.TERMINAL_CLOSE, handleTerminalClose);
  registerHandler(CRON_IPC_CHANNELS.LIST, handleCronListJobs);
  registerHandler(CRON_IPC_CHANNELS.GET, handleCronGetJob);
  registerHandler(CRON_IPC_CHANNELS.CREATE, handleCronCreateJob);
  registerHandler(CRON_IPC_CHANNELS.UPDATE, handleCronUpdateJob);
  registerHandler(CRON_IPC_CHANNELS.PAUSE, handleCronPauseJob);
  registerHandler(CRON_IPC_CHANNELS.RESUME, handleCronResumeJob);
  registerHandler(CRON_IPC_CHANNELS.TRIGGER, handleCronTriggerJob);
  registerHandler(CRON_IPC_CHANNELS.DELETE, handleCronDeleteJob);
  registerHandler(CRON_IPC_CHANNELS.DELIVERY_TARGETS, handleCronDeliveryTargets);
  registerHandler(CRON_IPC_CHANNELS.BUDGET, handleCronBudget);
  registerHandler(IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS, handleMarketplaceListPlugins);
  registerHandler(IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN, handleMarketplaceTogglePlugin);
  registerHandler(IPC_CHANNELS.MARKETPLACE_LIST_SKILLS, handleMarketplaceListSkills);
  registerHandler(IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL, handleMarketplaceToggleSkill);
  registerHandler(IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM, handleMarketplaceAddCustom);
  registerHandler(
    IPC_CHANNELS.MARKETPLACE_LIST_TOOL_PERMISSIONS,
    handleMarketplaceListToolPermissions,
  );
  registerHandler(IPC_CHANNELS.MARKETPLACE_SET_TOOL_PERMISSION, handleMarketplaceSetToolPermission);
  registerHandler(IPC_CHANNELS.PROVIDERS_SYNC, handleProvidersSync);
  registerHandler(IPC_CHANNELS.PROVIDERS_SAVE, handleProvidersSave);
  registerHandler(IPC_CHANNELS.PROVIDERS_DELETE, handleProvidersDelete);
  registerHandler(IPC_CHANNELS.PROVIDERS_TEST, handleProvidersTest);
  registerHandler(IPC_CHANNELS.SYSTEM_COMPUTER_USE_STATUS, handleComputerUseStatus);
  registerHandler(IPC_CHANNELS.SYSTEM_COMPUTER_USE_GRANT, handleComputerUseGrant);
  registerHandler(IPC_CHANNELS.TERMINAL_LIST_BACKENDS, handleListTerminalBackends);
  registerHandler(IPC_CHANNELS.TERMINAL_SELECT_BACKEND, handleSelectTerminalBackend);
  registerHandler(IPC_CHANNELS.SYSTEM_POOL_LIMITS_GET, handlePoolLimitsGet);
  registerHandler(IPC_CHANNELS.SYSTEM_POOL_LIMITS_SET, handlePoolLimitsSet);
  registerHandler(IPC_CHANNELS.SYSTEM_POOL_STATUS, handlePoolStatus);
  registerHandler(IPC_CHANNELS.SYSTEM_SCREENSHOT_STATUS, handleScreenshotStatus);
  registerHandler(IPC_CHANNELS.SYSTEM_SCREENSHOT_SET, handleScreenshotSet);
  registerHandler(IPC_CHANNELS.SYSTEM_CAPTURE_SCREEN, handleCaptureScreen);
  registerHandler(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_STATUS, handleQuickEntryStatus);
  registerHandler(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_SET, handleQuickEntrySet);
  registerHandler(IPC_CHANNELS.SYSTEM_UNINSTALL_SUMMARY, handleUninstallSummary);
  registerHandler(IPC_CHANNELS.SYSTEM_UPDATES_STATUS, handleUpdatesStatus);
  registerHandler(IPC_CHANNELS.SYSTEM_HOST_PREFS_GET, handleHostPrefsGet);
  registerHandler(IPC_CHANNELS.SYSTEM_HOST_PREFS_SET, handleHostPrefsSet);
  registerHandler(IPC_CHANNELS.MARKETPLACE_PROBE_PLUGIN, handleProbePluginRepo);

  const cleanupGatewayIpc = initializeGatewayIpcBridge(mainWindow, { backendPool });
  const cleanupSystemFileBridge = registerSystemFileBridge(mainWindow, {
    isPrivateUrlsAllowed: () => loadHostPreferences().allowPrivateUrls,
  });
  const cleanupSystemNotificationBridge = registerSystemNotificationBridge(mainWindow);
  const cleanupMcpOAuthCallbackHandlers = registerMcpOAuthCallbackHandlers();
  const cleanupProviderRadarHandlers = registerProviderRadarHandlers({
    allowPrivateUrls: () => loadHostPreferences().allowPrivateUrls,
  });

  return () => {
    cleanupGatewayIpc();
    cleanupSystemFileBridge();
    cleanupSystemNotificationBridge();
    cleanupMcpOAuthCallbackHandlers();
    cleanupProviderRadarHandlers();
    ptyBridge.cleanup();
    void backendPool.dispose();
    const quickEntryPrefs = loadHostPreferences();
    const cleanupCandidates = new Set(quickEntryRegistrationCandidates);
    cleanupCandidates.add(quickEntryPrefs.quickEntryShortcut);
    for (const shortcut of cleanupCandidates) {
      if (quickEntryPort?.isRegistered(shortcut)) quickEntryPort.unregister(shortcut);
    }
    windowActiveTasksMap.delete(mainWindow);
    for (const sessionId of [...terminalSessions.keys()]) {
      disposeTerminalSession(sessionId);
    }
    for (const channel of registeredChannels) {
      ipcMain.removeHandler(channel);
    }
  };
}

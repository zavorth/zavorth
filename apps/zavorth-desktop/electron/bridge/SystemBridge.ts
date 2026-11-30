import {
  ipcMain,
  BrowserWindow,
  dialog,
  shell,
  app,
  desktopCapturer,
  systemPreferences,
  globalShortcut,
} from 'electron';
import { exec, execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  IPC_CHANNELS,
  CRON_IPC_CHANNELS,
  type SystemArchitecture,
  type SystemInfo,
  type SystemPlatform,
  type TitleBarOverlayPayload,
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
  type GatewayPromptDispatchPayload,
  type GatewaySessionCreatePayload,
  type GatewaySessionSummary,
  type GatewayStatusPayload,
  type WorkspaceReadTreePayload,
  type WorkspaceReadFilePayload,
  type ReadFileResult,
  type FileTreeNode,
  type WorkspaceGetDiffPayload,
  type WorkspaceGetDiffResult,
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
  type CronJob,
  type CronJobCreatePayload,
  type CronJobUpdates,
  type CronDeliveryTarget,
  type CronBudgetOverview,
  type ExecutionIsolationMode,
  type HostRuntimePreferences,
} from './IpcContracts.js';
import { registerTerminalPtyBridge } from './TerminalPtyBridge.js';
import { dropFabricatedProjectRecords } from './ProjectRecords.js';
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
import {
  initializeGatewayIpcBridge,
  getGatewayClient,
  getActiveGatewayConnection,
} from './gateway/GatewayIpcBridge.js';
import { gatewayHttpBaseUrl } from './gateway/ConnectionProfile.js';
import { usesWindowControlsOverlay } from './WindowChrome.js';
import { registerSystemFileBridge } from './SystemFileBridge.js';
import { registerMcpOAuthCallbackHandlers } from './McpOAuthCallbackBridge.js';
import { registerProviderRadarHandlers } from './ProviderRadarBridge.js';
import { registerSystemNotificationBridge } from './SystemNotificationBridge.js';
import { getWorkspaceGitDiff } from './WorkspaceGitDiff.js';
import {
  applyQuickEntryShortcutUpdate,
  getQuickEntryShortcutStatus,
  type QuickEntryShortcutPort,
} from './QuickEntryShortcut.js';

export const ZAVORTH_CONFIG_DIR = path.join(os.homedir(), '.zavorth');
export const PROJECTS_FILE = path.join(ZAVORTH_CONFIG_DIR, 'desktop-projects.json');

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
        const pkg = JSON.parse(fs.readFileSync(candidatePkg, 'utf-8'));
        if (pkg.name === 'zavorth') {
          return current;
        }
      } catch {}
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

/**
 * Reads the operator's project list.
 *
 * The file is the list. A file that parses to an array is returned as-is,
 * including an empty array, because "the operator has no projects" is a real
 * answer. Only a missing file is a fresh profile, and a fresh profile gets the
 * one directory the host can prove: the workspace root it was started in. That
 * root is not written to disk — persistence begins with the operator's first
 * explicit add.
 */
function loadSavedProjects(defaultWorkspaceRoot: string): ProjectRecord[] {
  ensureConfigDir();
  if (fs.existsSync(PROJECTS_FILE)) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(PROJECTS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) {
        const records = parsed as ProjectRecord[];
        const kept = dropFabricatedProjectRecords(records);
        if (kept.length !== records.length) {
          console.warn(
            `Removed ${records.length - kept.length} project record(s) created by the previous demo seed.`,
          );
          saveProjects(kept);
        }
        return kept;
      }
      console.error('The desktop projects file does not contain a list.');
    } catch (err) {
      console.error('Failed to read desktop projects:', err);
    }
    return [];
  }

  const root = path.resolve(defaultWorkspaceRoot);
  return [
    {
      id: 'dev-workspace',
      name: path.basename(root) || root,
      path: root,
      createdAt: projectDirectoryBirthday(root),
    },
  ];
}

/** The directory's own creation time, when the filesystem can report it. */
function projectDirectoryBirthday(directory: string): number {
  try {
    return fs.statSync(directory).birthtimeMs;
  } catch {
    return Date.now();
  }
}

function saveProjects(projects: readonly ProjectRecord[]): void {
  ensureConfigDir();
  try {
    fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save desktop projects:', err);
  }
}

/**
 * The names the operator reads.
 *
 * `process.platform` and `process.arch` are identifiers for the program, not
 * for the person: `win32` and `x64` are not what anybody calls their
 * computer. The boundary translates once, and the surface never shows a raw
 * identifier.
 */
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

export interface SystemBridgeOptions {
  readonly onActivateQuickEntry?: () => void;
}

export function registerSystemBridge(
  mainWindow: BrowserWindow,
  workspaceRoot: string,
  options?: SystemBridgeOptions,
): () => void {
  const handleGetInfo = (): SystemInfo => {
    const totalMemBytes = os.totalmem();
    const freeMemBytes = os.freemem();
    const usedMemMb = Math.round((totalMemBytes - freeMemBytes) / (1024 * 1024));
    const totalMemMb = Math.round(totalMemBytes / (1024 * 1024));
    const cpuUsage = process.getCPUUsage();
    const cpuPercent = Math.max(0, Math.min(100, Math.round(cpuUsage.percentCPUUsage * 10) / 10));

    return {
      platform: PLATFORM_NAMES[process.platform] ?? 'Other',
      architecture: ARCHITECTURE_NAMES[process.arch] ?? 'Other',
      electronVersion: process.versions.electron,
      appVersion: app.getVersion(),
      cpuPercent,
      memoryUsedMb: usedMemMb,
      memoryTotalMb: totalMemMb,
    };
  };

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

  const handleListProjects = (): ProjectRecord[] => {
    return loadSavedProjects(workspaceRoot);
  };

  /**
   * Opens the native folder picker.
   *
   * The title travels from the renderer, in the language the operator reads:
   * a native dialog that says something else is a dialog the operator has to
   * translate in their head.
   */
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
    const name = path.basename(selectedPath);
    return {
      canceled: false,
      path: selectedPath,
      name,
    };
  };

  const handleAddProject = (_event: Electron.IpcMainInvokeEvent, payload: { path: string; name?: string }): ProjectRecord => {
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

    const updated = [newRecord, ...current];
    saveProjects(updated);
    return newRecord;
  };

  const handleDeleteProject = (_event: Electron.IpcMainInvokeEvent, payload: { id: string }): boolean => {
    const current = loadSavedProjects(workspaceRoot);
    const updated = current.filter((p) => p.id !== payload.id);
    saveProjects(updated);
    return true;
  };

  const handleOpenExplorer = async (_event: Electron.IpcMainInvokeEvent, payload: { path: string }): Promise<boolean> => {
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
    } catch {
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

  const buildTree = (dirPath: string, rootPath: string, depth: number, maxDepth: number): FileTreeNode[] => {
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
          const children = buildTree(fullPath, rootPath, depth + 1, maxDepth);
          nodes.push({
            name: entry.name,
            path: fullPath,
            relativePath,
            isDirectory: true,
            children,
          });
        } else {
          let size = 0;
          try {
            size = fs.statSync(fullPath).size;
          } catch {}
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
    } catch (err) {
      console.error('Failed to read directory:', dirPath, err);
      return [];
    }
  };

  const handleWorkspaceReadTree = (
    _event: Electron.IpcMainInvokeEvent,
    payload?: WorkspaceReadTreePayload
  ): readonly FileTreeNode[] => {
    const prefs = loadHostPreferences();
    if (!prefs.repoScanEnabled) {
      return [];
    }
    const scanRoot = payload?.rootPath && fs.existsSync(payload.rootPath)
      ? path.resolve(payload.rootPath)
      : path.resolve(workspaceRoot);
    const maxDepth = payload?.maxDepth ?? 4;
    return buildTree(scanRoot, scanRoot, 0, maxDepth);
  };

  const inferLanguage = (ext: string): string => {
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
  };

  const handleWorkspaceReadFile = (
    _event: Electron.IpcMainInvokeEvent,
    payload: WorkspaceReadFilePayload
  ): ReadFileResult => {
    const targetPath = path.resolve(payload.filePath);
    if (!fs.existsSync(targetPath)) {
      throw new Error(`File does not exist: ${targetPath}`);
    }
    const prefs = loadHostPreferences();
    const maxChars = Math.max(1_000, Math.min(2_000_000, prefs.fileReadMaxChars || 120_000));
    const stats = fs.statSync(targetPath);
    if (stats.size > 2 * 1024 * 1024) {
      return {
        path: targetPath,
        relativePath: payload.rootPath ? path.relative(payload.rootPath, targetPath).replace(/\\/g, '/') : path.basename(targetPath),
        content: '// [File exceeds 2MB preview limit]',
        language: 'plaintext',
        size: stats.size,
      };
    }
    const rawContent = fs.readFileSync(targetPath, 'utf-8');
    const content =
      rawContent.length > maxChars
        ? `${rawContent.slice(0, maxChars)}\n// [Truncated at ${maxChars} chars by workspace.file_read_max_chars]`
        : rawContent;
    const ext = path.extname(targetPath).replace(/^\./, '').toLowerCase();
    const relPath = payload.rootPath ? path.relative(payload.rootPath, targetPath).replace(/\\/g, '/') : path.basename(targetPath);
    return {
      path: targetPath,
      relativePath: relPath,
      content,
      language: inferLanguage(ext),
      size: stats.size,
    };
  };

  const handleWorkspaceGetDiff = async (
    _event: Electron.IpcMainInvokeEvent,
    payload?: WorkspaceGetDiffPayload
  ): Promise<WorkspaceGetDiffResult> => {
    const targetCwd = payload?.cwd && fs.existsSync(payload.cwd) ? path.resolve(payload.cwd) : path.resolve(workspaceRoot);

    return getWorkspaceGitDiff(targetCwd);
  };

  const handleTerminalExecute = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalExecutePayload
  ): Promise<TerminalExecuteResult> => {
    const startTime = Date.now();
    const targetCwd = payload.cwd && fs.existsSync(payload.cwd) ? payload.cwd : workspaceRoot;
    const prefs = loadHostPreferences();
    const backendReport = await detectTerminalBackends(prefs.terminalBackend);
    const activeBackend = backendReport.backends.find((b) => b.active);

    return new Promise((resolve) => {
      exec(
        payload.command,
        {
          cwd: targetCwd,
          ...(activeBackend?.executable && activeBackend.name !== 'wsl'
            ? { shell: activeBackend.executable }
            : {}),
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
        }
      );
    });
  };

  const handleGetRuntimeState = async (
    _event: Electron.IpcMainInvokeEvent,
    _payload: { sessionKey?: string },
  ): Promise<RuntimeStateSnapshotPayload | null> => {
    // The Gateway owns the runtime facts, and it publishes them as session
    // events (`session.info`) rather than serving a pull snapshot — the
    // desktop's gateway stores already consume those events. Reporting a
    // synthesized snapshot here would invent a state the Gateway never sent,
    // so the desktop says "unknown" until the event lands.
    return null;
  };

  const handleSetModel = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: SetModelPayload,
  ): Promise<boolean> => {
    const client = getGatewayClient();
    if (!client) return false;
    try {
      // Canonical per-session model write (`session.patch`). The Gateway
      // records the profile as `<model> --provider <provider>`.
      await client.patchSession({
        sessionId: payload.sessionKey,
        modelProfile: `${payload.modelId} --provider ${payload.providerId}`,
      });
      return true;
    } catch (err) {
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
      // The Gateway has no per-session effort field; `reasoning` is the global
      // config key the control socket serves (`config.set` patches zavorth.yml).
      await client.setRuntimeConfig({
        key: 'reasoning',
        value: payload.level,
      });
      return true;
    } catch (err) {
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
    // The renderer names a project; the Gateway needs the directory. Resolve
    // it from the stored projects when the path was not sent along.
    const workspacePath = payload.workspacePath
      ?? loadSavedProjects(workspaceRoot).find((p) => p.id === payload.workspaceId)?.path;
    if (!workspacePath) return false;
    try {
      // Canonical per-session workspace write (`session.patch`, workspaceHint).
      await client.patchSession({
        sessionId: payload.sessionKey,
        workspaceHint: workspacePath,
      });
      return true;
    } catch (err) {
      console.error('Failed to set the workspace on the gateway:', err);
      return false;
    }
  };

  const handleSetPermission = async (
    _event: Electron.IpcMainInvokeEvent,
    _payload: SetPermissionPayload,
  ): Promise<boolean> => {
    // The control socket has no client-side session-permission-mode write.
    // A permission is decided by answering a pending permission request
    // (`approval.resolve`), and the product mode (`runtime.mode.set`) is a
    // different axis. The desktop keeps the mode locally for rendering and
    // reports "not applied" rather than fabricating a write that cannot exist.
    return false;
  };

  const handleDispatchPrompt = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: GatewayPromptDispatchPayload
  ): Promise<{ ok: boolean }> => {
    try {
      const client = getGatewayClient();
      if (!client) throw new Error('Gateway client not initialized');
      await client.submitPrompt({ sessionId: payload.sessionId, message: payload.prompt });
      return { ok: true };
    } catch (err) {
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
    } catch (err) {
      console.error('Failed to interrupt the session on the gateway:', err);
      return false;
    }
  };

  const handleGetGatewayStatus = async (): Promise<GatewayStatusPayload> => {
    // Status is a local fact about this desktop's connection, not a Gateway
    // query: the transport already knows whether it is connected and where.
    const client = getGatewayClient();
    const profile = getActiveGatewayConnection();
    if (!client || !profile) {
      return {
        connected: false,
        url: '',
        activePort: 0,
        mode: 'disconnected',
        profileName: profile?.id ?? 'default',
      };
    }
    const connected = client.state === 'connected';
    let activePort = 0;
    try {
      activePort = Number(new URL(profile.url).port) || 0;
    } catch {
      activePort = 0;
    }
    let serverVersion: string | undefined;
    const profileName = profile.id;
    if (connected) {
      try {
        const ready = await Promise.race([
          client.waitUntilReady(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 150)),
        ]);
        if (ready) {
          if (typeof ready.capabilities?.protocolVersion === 'string' && ready.capabilities.protocolVersion.length > 0) {
            serverVersion = ready.capabilities.protocolVersion;
          }
        }
      } catch {
        serverVersion = undefined;
      }
    }
    return {
      connected,
      url: connected ? profile.url : '',
      activePort,
      mode: connected ? 'live-gateway' : 'disconnected',
      profileName,
      ...(serverVersion ? { serverVersion } : {}),
    };
  };

  const handleListGatewaySessions = async (): Promise<readonly GatewaySessionSummary[]> => {
    try {
      const client = getGatewayClient();
      if (!client) return [];
      const result = await client.listSessions({});
      // The Gateway owns the facts; the desktop maps what exists and leaves
      // the rest undefined instead of inventing values.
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
    } catch (err) {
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

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_INFO, handleGetInfo);
  ipcMain.handle(IPC_CHANNELS.WINDOW_SET_TITLE_BAR_OVERLAY, handleSetTitleBarOverlay);
  ipcMain.handle(IPC_CHANNELS.AGENT_DISPATCH_PROMPT, handleDispatchPrompt);
  ipcMain.handle(IPC_CHANNELS.GATEWAY_CANCEL_PROMPT, handleCancelPrompt);
  ipcMain.handle(IPC_CHANNELS.GATEWAY_GET_STATUS, handleGetGatewayStatus);
  ipcMain.handle(IPC_CHANNELS.SESSION_GATEWAY_LIST, handleListGatewaySessions);
  ipcMain.handle(IPC_CHANNELS.SESSION_GATEWAY_CREATE, handleCreateGatewaySession);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_LIST_PROJECTS, handleListProjects);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_OPEN_DIALOG, handleOpenDialog);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_ADD_PROJECT, handleAddProject);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT, handleDeleteProject);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER, handleOpenExplorer);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_READ_TREE, handleWorkspaceReadTree);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_READ_FILE, handleWorkspaceReadFile);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_GET_DIFF, handleWorkspaceGetDiff);
  ipcMain.handle(IPC_CHANNELS.RUNTIME_GET_STATE, handleGetRuntimeState);
  ipcMain.handle(IPC_CHANNELS.RUNTIME_SET_MODEL, handleSetModel);
  ipcMain.handle(IPC_CHANNELS.RUNTIME_SET_EFFORT, handleSetEffort);
  ipcMain.handle(IPC_CHANNELS.RUNTIME_SET_WORKSPACE, handleSetWorkspace);
  ipcMain.handle(IPC_CHANNELS.RUNTIME_SET_PERMISSION, handleSetPermission);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_EXECUTE, handleTerminalExecute);

  // ── Cron IPC handlers (reuses the legacy /api/cron contract) ─────────────
  // The Gateway serves /api/cron/* over HTTP; the desktop forwards IPC calls
  // to those endpoints. No new store, no new tile — surfaces call SessionBus.

  async function cronBaseUrl(): Promise<string> {
    // REST and WebSocket calls must follow the same authoritative profile.
    const profile = getActiveGatewayConnection();
    if (!profile) throw new Error('No active gateway connection is available');
    return gatewayHttpBaseUrl(profile);
  }

  async function cronFetch<T>(
    path: string,
    init?: RequestInit
  ): Promise<T> {
    const base = await cronBaseUrl();
    const res = await fetch(`${base}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Cron API ${path} failed (${res.status}): ${body}`);
    }
    return (await res.json()) as T;
  }

  const handleCronListJobs = async (): Promise<readonly CronJob[]> => {
    return cronFetch<CronJob[]>('/api/cron/jobs');
  };

  const handleCronGetJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string }
  ): Promise<CronJob> => {
    return cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}`);
  };

  const handleCronCreateJob = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: CronJobCreatePayload
  ): Promise<CronJob> => {
    return cronFetch<CronJob>('/api/cron/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  };

  const handleCronUpdateJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId, updates }: { jobId: string; updates: CronJobUpdates }
  ): Promise<CronJob> => {
    return cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}`, {
      method: 'PUT',
      body: JSON.stringify({ updates }),
    });
  };

  const handleCronPauseJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string }
  ): Promise<CronJob> => {
    return cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/pause`, {
      method: 'POST',
    });
  };

  const handleCronResumeJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string }
  ): Promise<CronJob> => {
    return cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/resume`, {
      method: 'POST',
    });
  };

  const handleCronTriggerJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string }
  ): Promise<CronJob> => {
    return cronFetch<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}/trigger`, {
      method: 'POST',
    });
  };

  const handleCronDeleteJob = async (
    _event: Electron.IpcMainInvokeEvent,
    { jobId }: { jobId: string }
  ): Promise<{ ok: boolean }> => {
    return cronFetch<{ ok: boolean }>(`/api/cron/jobs/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
    });
  };

  const handleCronDeliveryTargets = async (): Promise<readonly CronDeliveryTarget[]> => {
    const { targets } = await cronFetch<{ targets: CronDeliveryTarget[] }>('/api/cron/delivery-targets');
    return targets ?? [];
  };

  const handleCronBudget = async (): Promise<CronBudgetOverview> => {
    return cronFetch<CronBudgetOverview>('/api/cron/budget');
  };

  // ── Native host capabilities (computer use, terminal backends, capture, quick entry, updates) ──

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
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture').catch(() => {});
    } else if (process.platform === 'win32') {
      const current = await handleComputerUseStatus();
      if (!current.ready) {
        await shell.openExternal('ms-settings:privacy').catch(() => {});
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
    persist: () => {},
  });
  if (initialQuickEntryStatus.errorCode) {
    console.warn('Failed to restore quick-entry global shortcut:', initialQuickEntryStatus.errorCode);
  }

  ipcMain.handle(CRON_IPC_CHANNELS.LIST, handleCronListJobs);
  ipcMain.handle(CRON_IPC_CHANNELS.GET, handleCronGetJob);
  ipcMain.handle(CRON_IPC_CHANNELS.CREATE, handleCronCreateJob);
  ipcMain.handle(CRON_IPC_CHANNELS.UPDATE, handleCronUpdateJob);
  ipcMain.handle(CRON_IPC_CHANNELS.PAUSE, handleCronPauseJob);
  ipcMain.handle(CRON_IPC_CHANNELS.RESUME, handleCronResumeJob);
  ipcMain.handle(CRON_IPC_CHANNELS.TRIGGER, handleCronTriggerJob);
  ipcMain.handle(CRON_IPC_CHANNELS.DELETE, handleCronDeleteJob);
  ipcMain.handle(CRON_IPC_CHANNELS.DELIVERY_TARGETS, handleCronDeliveryTargets);
  ipcMain.handle(CRON_IPC_CHANNELS.BUDGET, handleCronBudget);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_COMPUTER_USE_STATUS, handleComputerUseStatus);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_COMPUTER_USE_GRANT, handleComputerUseGrant);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_LIST_BACKENDS, handleListTerminalBackends);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_SELECT_BACKEND, handleSelectTerminalBackend);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_POOL_LIMITS_GET, handlePoolLimitsGet);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_POOL_LIMITS_SET, handlePoolLimitsSet);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_POOL_STATUS, handlePoolStatus);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_SCREENSHOT_STATUS, handleScreenshotStatus);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_SCREENSHOT_SET, handleScreenshotSet);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_CAPTURE_SCREEN, handleCaptureScreen);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_STATUS, handleQuickEntryStatus);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_SET, handleQuickEntrySet);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_UNINSTALL_SUMMARY, handleUninstallSummary);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_UPDATES_STATUS, handleUpdatesStatus);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_HOST_PREFS_GET, handleHostPrefsGet);
  ipcMain.handle(IPC_CHANNELS.SYSTEM_HOST_PREFS_SET, handleHostPrefsSet);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_PROBE_PLUGIN, handleProbePluginRepo);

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
    void backendPool.dispose();
    ptyBridge.cleanup();
    cleanupGatewayIpc();
    cleanupSystemFileBridge();
    cleanupSystemNotificationBridge();
    cleanupMcpOAuthCallbackHandlers();
    cleanupProviderRadarHandlers();
    const quickEntryPrefs = loadHostPreferences();
    const cleanupCandidates = new Set(quickEntryRegistrationCandidates);
    cleanupCandidates.add(quickEntryPrefs.quickEntryShortcut);
    for (const shortcut of cleanupCandidates) {
      if (quickEntryPort?.isRegistered(shortcut)) quickEntryPort.unregister(shortcut);
    }
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_GET_INFO);
    ipcMain.removeHandler(IPC_CHANNELS.WINDOW_SET_TITLE_BAR_OVERLAY);
    ipcMain.removeHandler(IPC_CHANNELS.AGENT_DISPATCH_PROMPT);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_CANCEL_PROMPT);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_GET_STATUS);
    ipcMain.removeHandler(IPC_CHANNELS.SESSION_GATEWAY_LIST);
    ipcMain.removeHandler(IPC_CHANNELS.SESSION_GATEWAY_CREATE);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_LIST_PROJECTS);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_OPEN_DIALOG);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_ADD_PROJECT);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_READ_TREE);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_READ_FILE);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_GET_DIFF);
    ipcMain.removeHandler(IPC_CHANNELS.RUNTIME_GET_STATE);
    ipcMain.removeHandler(IPC_CHANNELS.RUNTIME_SET_MODEL);
    ipcMain.removeHandler(IPC_CHANNELS.RUNTIME_SET_EFFORT);
    ipcMain.removeHandler(IPC_CHANNELS.RUNTIME_SET_WORKSPACE);
    ipcMain.removeHandler(IPC_CHANNELS.RUNTIME_SET_PERMISSION);
    ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_EXECUTE);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_COMPUTER_USE_STATUS);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_COMPUTER_USE_GRANT);
    ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_LIST_BACKENDS);
    ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_SELECT_BACKEND);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_POOL_LIMITS_GET);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_POOL_LIMITS_SET);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_POOL_STATUS);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_SCREENSHOT_STATUS);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_SCREENSHOT_SET);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_CAPTURE_SCREEN);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_STATUS);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_SET);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_UNINSTALL_SUMMARY);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_UPDATES_STATUS);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_HOST_PREFS_GET);
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_HOST_PREFS_SET);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_PROBE_PLUGIN);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.LIST);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.GET);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.CREATE);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.UPDATE);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.PAUSE);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.RESUME);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.TRIGGER);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.DELETE);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.DELIVERY_TARGETS);
    ipcMain.removeHandler(CRON_IPC_CHANNELS.BUDGET);
  };
}

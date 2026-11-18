import { ipcMain, BrowserWindow, dialog, shell, app } from 'electron';
import { exec } from 'child_process';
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
  type WorkspaceDiffItem,
  type WorkspaceDiffHunk,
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
} from './IpcContracts.js';
import { initializeGatewayIpcBridge, getGatewayClient } from './gateway/GatewayIpcBridge.js';
import { resolveGatewayConnectionProfile, gatewayHttpBaseUrl } from './gateway/ConnectionProfile.js';
import { usesWindowControlsOverlay } from './WindowChrome.js';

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

function loadSavedProjects(defaultWorkspaceRoot: string): ProjectRecord[] {
  ensureConfigDir();
  try {
    if (fs.existsSync(PROJECTS_FILE)) {
      const content = fs.readFileSync(PROJECTS_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as ProjectRecord[];
      }
    }
  } catch (err) {
    console.error('Failed to read desktop projects:', err);
  }

  // Default initial projects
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

export function registerSystemBridge(mainWindow: BrowserWindow, workspaceRoot: string): () => void {
  const handleGetInfo = (): SystemInfo => {
    return {
      platform: PLATFORM_NAMES[process.platform] ?? 'Other',
      architecture: ARCHITECTURE_NAMES[process.arch] ?? 'Other',
      electronVersion: process.versions.electron,
      appVersion: app.getVersion(),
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

  const parseGitUnifiedDiff = (diffOutput: string): WorkspaceDiffItem[] => {
    const items: WorkspaceDiffItem[] = [];
    const fileChunks = diffOutput.split(/^diff --git /m);

    for (const chunk of fileChunks) {
      if (!chunk.trim()) continue;
      const lines = chunk.split('\n');
      const headerLine = lines[0] || '';
      const match = headerLine.match(/a\/(.+?)\s+b\/(.+)/);
      const fileName = match ? match[2].trim() : (lines[0].split(' ').pop() || 'unknown');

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
        items.push({
          file: fileName,
          additions,
          deletions,
          hunks,
        });
      }
    }

    return items;
  };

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
    const content = fs.readFileSync(targetPath, 'utf-8');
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

    return new Promise((resolve) => {
      // Step 1: Detect branch
      exec('git rev-parse --abbrev-ref HEAD', { cwd: targetCwd }, (branchErr, branchOut) => {
        const branch = !branchErr && branchOut ? branchOut.trim() : 'main';

        // Step 2: Run git diff HEAD to capture all working tree changes
        exec('git diff HEAD', { cwd: targetCwd, maxBuffer: 4 * 1024 * 1024 }, (diffErr, diffOut) => {
          let output = !diffErr && diffOut ? diffOut : '';

          // If git diff HEAD is empty, try git diff (for uncommitted unstaged)
          if (!output.trim()) {
            exec('git diff', { cwd: targetCwd, maxBuffer: 4 * 1024 * 1024 }, (_unstagedErr, unstagedOut) => {
              const parsed = parseGitUnifiedDiff(unstagedOut || '');
              let totalAdd = 0;
              let totalDel = 0;
              for (const f of parsed) {
                totalAdd += f.additions;
                totalDel += f.deletions;
              }
              resolve({
                branch,
                files: parsed,
                totalAdditions: totalAdd,
                totalDeletions: totalDel,
              });
            });
            return;
          }

          const parsed = parseGitUnifiedDiff(output);
          let totalAdd = 0;
          let totalDel = 0;
          for (const f of parsed) {
            totalAdd += f.additions;
            totalDel += f.deletions;
          }
          resolve({
            branch,
            files: parsed,
            totalAdditions: totalAdd,
            totalDeletions: totalDel,
          });
        });
      });
    });
  };

  const handleTerminalExecute = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalExecutePayload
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

  const handleGetGatewayStatus = (): GatewayStatusPayload => {
    // Status is a local fact about this desktop's connection, not a Gateway
    // query: the transport already knows whether it is connected and where.
    const client = getGatewayClient();
    if (!client) {
      return { connected: false, url: '', activePort: 0, mode: 'disconnected' };
    }
    const profile = resolveGatewayConnectionProfile();
    const connected = client.state === 'connected';
    const portMatch = profile.url.match(/:(\d+)/);
    return {
      connected,
      url: connected ? profile.url : '',
      activePort: portMatch ? Number(portMatch[1]) : 0,
      mode: connected ? 'live-gateway' : 'disconnected',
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
    // The profile describes the WebSocket control surface; REST endpoints
    // live on the HTTP base of the same Gateway.
    return gatewayHttpBaseUrl(resolveGatewayConnectionProfile());
  }

  async function gatewayFetch<T>(
    endpointPath: string,
    init?: RequestInit
  ): Promise<T> {
    const profile = resolveGatewayConnectionProfile();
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

  async function cronFetch<T>(
    endpointPath: string,
    init?: RequestInit
  ): Promise<T> {
    return gatewayFetch<T>(endpointPath, init);
  }

  // ── Marketplace & AI Providers Harness IPC handlers ─────────────────────

  const handleMarketplaceListPlugins = async (): Promise<readonly MarketplaceItemPayload[]> => {
    try {
      const data = await gatewayFetch<{
        plugins?: Array<{ id: string; name: string; description: string; installed?: boolean; enabled?: boolean; author?: string; tags?: string[] }>;
        mcpServers?: Array<{ name: string; command?: string; enabled?: boolean; connected?: boolean; description?: string }>;
        mcpCatalog?: Array<{ id?: string; name: string; description?: string; category?: string }>;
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
    } catch {
      return [];
    }
  };

  const handleMarketplaceTogglePlugin = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceTogglePayload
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
        entries?: Array<{ id: string; name: string; displayName?: string | null; description?: string; sourceLabel?: string | null; bundleTags?: string[] }>;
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
        capabilities: Array.isArray(entry.bundleTags) && entry.bundleTags.length > 0 ? entry.bundleTags : ['Skill'],
        category: 'skills',
      }));
    } catch {
      return [];
    }
  };

  const handleMarketplaceToggleSkill = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceTogglePayload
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
    payload: MarketplaceAddCustomPayload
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
        '/api/marketplace/tool-permissions'
      );
      return data.permissions || {};
    } catch {
      return {};
    }
  };

  const handleMarketplaceSetToolPermission = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: MarketplaceToolPermissionPayload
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
    } catch {
      // Fallback to /api/config below if v1 providers route is offline
    }
    try {
      const cfg = await gatewayFetch<{
        providers?: Record<string, { enabled?: boolean; baseUrl?: string; model?: string; models?: string[]; apiKey?: string }>;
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
    } catch {
      return [];
    }
  };

  const handleProvidersSave = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: HarnessProviderSavePayload
  ): Promise<MarketplaceOperationResult> => {
    try {
      const cfg: Record<string, unknown> = await gatewayFetch<Record<string, unknown>>('/api/config').catch(
        (): Record<string, unknown> => ({}),
      );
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
        ...(payload.apiKey && payload.apiKey.trim().length > 0 ? { apiKey: payload.apiKey.trim() } : {}),
      };
      await gatewayFetch('/api/config', {
        method: 'PUT',
        body: JSON.stringify({ config: { ...cfg, providers: currentProviders } }),
      });

      if (payload.apiKey && payload.apiKey.trim().length > 0) {
        const controlBase = (process.env.ZAVORTH_CONTROL_URL || (await cronBaseUrl())).replace(/\/+$/, '');
        const profile = resolveGatewayConnectionProfile();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (profile.token) headers['Authorization'] = `Bearer ${profile.token}`;
        await fetch(`${controlBase}/api/v2/providers/${encodeURIComponent(payload.id)}/credentials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ apiKey: payload.apiKey.trim(), baseUrl: payload.baseUrl }),
        }).catch(() => undefined);
      }

      if (payload.enabled && payload.defaultModel) {
        await gatewayFetch('/api/model/set', {
          method: 'POST',
          body: JSON.stringify({ provider: payload.id, model: payload.defaultModel }),
        }).catch(() => undefined);
      }
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleProvidersDelete = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: { id: string }
  ): Promise<MarketplaceOperationResult> => {
    try {
      const cfg: Record<string, unknown> = await gatewayFetch<Record<string, unknown>>('/api/config').catch(
        (): Record<string, unknown> => ({}),
      );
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
    payload: { id: string; baseUrl?: string; apiKey?: string; defaultModel?: string }
  ): Promise<HarnessProviderTestResult> => {
    const start = Date.now();
    try {
      const res = await gatewayFetch<{ data?: { ok?: boolean; latencyMs?: number; error?: string }; ok?: boolean; latencyMs?: number; error?: string }>(
        `/api/v1/providers/${encodeURIComponent(payload.id)}/test`,
        { method: 'POST', body: JSON.stringify(payload) }
      );
      const inner = res?.data ?? res;
      return {
        ok: inner?.ok !== false,
        latencyMs: typeof inner?.latencyMs === 'number' ? inner.latencyMs : Date.now() - start,
        error: inner?.error,
      };
    } catch {
      if (payload.baseUrl && /^https?:\/\//i.test(payload.baseUrl)) {
        try {
          const probe = await fetch(payload.baseUrl, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
          return { ok: probe.status < 500, latencyMs: Date.now() - start };
        } catch (probeErr: unknown) {
          return {
            ok: false,
            latencyMs: Date.now() - start,
            error: probeErr instanceof Error ? probeErr.message : String(probeErr),
          };
        }
      }
      return { ok: false, latencyMs: Date.now() - start, error: 'Harness test endpoint unreachable' };
    }
  };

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
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS, handleMarketplaceListPlugins);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN, handleMarketplaceTogglePlugin);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_LIST_SKILLS, handleMarketplaceListSkills);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL, handleMarketplaceToggleSkill);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM, handleMarketplaceAddCustom);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_LIST_TOOL_PERMISSIONS, handleMarketplaceListToolPermissions);
  ipcMain.handle(IPC_CHANNELS.MARKETPLACE_SET_TOOL_PERMISSION, handleMarketplaceSetToolPermission);
  ipcMain.handle(IPC_CHANNELS.PROVIDERS_SYNC, handleProvidersSync);
  ipcMain.handle(IPC_CHANNELS.PROVIDERS_SAVE, handleProvidersSave);
  ipcMain.handle(IPC_CHANNELS.PROVIDERS_DELETE, handleProvidersDelete);
  ipcMain.handle(IPC_CHANNELS.PROVIDERS_TEST, handleProvidersTest);

  const cleanupGatewayIpc = initializeGatewayIpcBridge(mainWindow);

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_GET_INFO);
    ipcMain.removeHandler(IPC_CHANNELS.WINDOW_SET_TITLE_BAR_OVERLAY);
    ipcMain.removeHandler(IPC_CHANNELS.AGENT_DISPATCH_PROMPT);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_CANCEL_PROMPT);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_GET_STATUS);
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
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_LIST_SKILLS);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_LIST_TOOL_PERMISSIONS);
    ipcMain.removeHandler(IPC_CHANNELS.MARKETPLACE_SET_TOOL_PERMISSION);
    ipcMain.removeHandler(IPC_CHANNELS.PROVIDERS_SYNC);
    ipcMain.removeHandler(IPC_CHANNELS.PROVIDERS_SAVE);
    ipcMain.removeHandler(IPC_CHANNELS.PROVIDERS_DELETE);
    ipcMain.removeHandler(IPC_CHANNELS.PROVIDERS_TEST);
  };
}

import { ipcMain, BrowserWindow, dialog, shell } from 'electron';
import { exec } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  IPC_CHANNELS,
  type SystemInfo,
  type WindowControlPayload,
  type ProjectRecord,
  type OpenDirectoryResult,
  type RuntimeStateSnapshotPayload,
  type SetModelPayload,
  type SetEffortPayload,
  type SetWorkspacePayload,
  type SetPermissionPayload,
  type TerminalExecutePayload,
  type TerminalExecuteResult,
  type GatewayPromptDispatchPayload,
  type GatewayStatusPayload,
  type WorkspaceReadTreePayload,
  type WorkspaceReadFilePayload,
  type ReadFileResult,
  type FileTreeNode,
  type WorkspaceGetDiffPayload,
  type WorkspaceGetDiffResult,
  type WorkspaceDiffItem,
  type WorkspaceDiffHunk,
} from './IpcContracts.js';
import { gatewayStreamBridge } from './GatewayStreamBridge.js';
import { registerTerminalBridge } from './TerminalBridge.js';
import { registerSessionDatabaseBridge } from './SessionDatabase.js';

const ZAVORTH_CONFIG_DIR = path.join(os.homedir(), '.zavorth');
const PROJECTS_FILE = path.join(ZAVORTH_CONFIG_DIR, 'desktop-projects.json');

function findZavorthProjectRoot(startPath: string): string {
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

export function registerSystemBridge(mainWindow: BrowserWindow, workspaceRoot: string): () => void {
  const handleGetInfo = (): SystemInfo => {
    return {
      platform: process.platform,
      arch: process.arch,
      version: process.versions.electron,
      workspaceRoot: path.resolve(workspaceRoot),
    };
  };

  const handleWindowControl = (_event: Electron.IpcMainInvokeEvent, payload: WindowControlPayload): void => {
    switch (payload.action) {
      case 'minimize':
        mainWindow.minimize();
        break;
      case 'maximize':
        if (mainWindow.isMaximized()) {
          mainWindow.unmaximize();
        } else {
          mainWindow.maximize();
        }
        break;
      case 'close':
        mainWindow.close();
        break;
      case 'toggle-devtools':
        mainWindow.webContents.toggleDevTools();
        break;
    }
  };

  const handleListProjects = (): ProjectRecord[] => {
    return loadSavedProjects(workspaceRoot);
  };

  const handleOpenDialog = async (): Promise<OpenDirectoryResult> => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open Workspace or Project Folder',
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

  const handleGetRuntimeState = (): RuntimeStateSnapshotPayload => {
    const zavorthRoot = findZavorthProjectRoot(workspaceRoot);
    const busPath = path.join(zavorthRoot, 'data', 'runtime', 'zavorth-runtime-state-bus.json');
    if (fs.existsSync(busPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(busPath, 'utf-8'));
        const state = parsed.state || {};
        return {
          model: {
            id: state.model?.id || 'deepseek-v4',
            label: state.model?.label || 'DeepSeek-V4.1-Flash',
            provider: state.model?.provider || 'DeepSeek',
            connected: Boolean(state.model?.connected),
            connectedModelIds: state.model?.connectedModelIds || ['deepseek-v4', 'claude-37-sonnet', 'zavorth:core'],
          },
          effort: {
            level: state.effort?.level || 'standard',
            requestedLevel: state.effort?.snapshot?.requestedLevel,
            effectiveLevel: state.effort?.snapshot?.effectiveLevel,
          },
          workspace: {
            id: state.workspace?.id || 'dev-workspace',
            label: state.workspace?.label || 'DEV WORKSPACE',
            path: state.workspace?.path || workspaceRoot,
          },
          permissionsMode: 'Workspace Auto',
        };
      } catch (err) {
        console.error('Failed to parse zavorth-runtime-state-bus.json:', err);
      }
    }
    return {
      model: {
        id: 'deepseek-v4',
        label: 'DeepSeek-V4.1-Flash',
        provider: 'DeepSeek',
        connected: true,
        connectedModelIds: ['deepseek-v4', 'claude-37-sonnet'],
      },
      effort: { level: 'standard' },
      workspace: { id: 'dev-workspace', label: 'DEV WORKSPACE', path: workspaceRoot },
      permissionsMode: 'Workspace Auto',
    };
  };

  const handleSetModel = (_event: Electron.IpcMainInvokeEvent, payload: SetModelPayload): boolean => {
    const zavorthRoot = findZavorthProjectRoot(workspaceRoot);
    const busPath = path.join(zavorthRoot, 'data', 'runtime', 'zavorth-runtime-state-bus.json');
    try {
      if (fs.existsSync(busPath)) {
        const parsed = JSON.parse(fs.readFileSync(busPath, 'utf-8'));
        if (!parsed.state) parsed.state = {};
        parsed.state.model = {
          id: payload.modelId,
          label: payload.label || payload.modelId,
          provider: payload.providerId,
          connected: true,
          connectedModelIds: parsed.state.model?.connectedModelIds || [payload.modelId],
          selectedAt: new Date().toISOString(),
          source: 'desktop-ux',
        };
        parsed.updatedAt = new Date().toISOString();
        fs.writeFileSync(busPath, JSON.stringify(parsed, null, 2), 'utf-8');
      }

      const prefPath = path.join(zavorthRoot, 'data', 'runtime', 'provider-selection-preferences.json');
      const prefData = {
        providerId: payload.providerId.toLowerCase(),
        modelId: payload.modelId,
        source: 'desktop-ui',
        updatedAt: new Date().toISOString(),
        receiptId: `rec-desktop-${Date.now()}`,
      };
      fs.writeFileSync(prefPath, JSON.stringify(prefData, null, 2), 'utf-8');
      return true;
    } catch (err) {
      console.error('Failed to persist model in zavorth backend:', err);
      return false;
    }
  };

  const handleSetEffort = (_event: Electron.IpcMainInvokeEvent, payload: SetEffortPayload): boolean => {
    const zavorthRoot = findZavorthProjectRoot(workspaceRoot);
    const busPath = path.join(zavorthRoot, 'data', 'runtime', 'zavorth-runtime-state-bus.json');
    try {
      if (fs.existsSync(busPath)) {
        const parsed = JSON.parse(fs.readFileSync(busPath, 'utf-8'));
        if (!parsed.state) parsed.state = {};
        const normalizedLevel = payload.level.toLowerCase();
        if (!parsed.state.effort) parsed.state.effort = {};
        parsed.state.effort.level = normalizedLevel;
        if (parsed.state.effort.snapshot) {
          parsed.state.effort.snapshot.requestedLevel = normalizedLevel;
          parsed.state.effort.snapshot.effectiveLevel = normalizedLevel;
        }
        parsed.updatedAt = new Date().toISOString();
        fs.writeFileSync(busPath, JSON.stringify(parsed, null, 2), 'utf-8');
        return true;
      }
    } catch (err) {
      console.error('Failed to persist effort in zavorth backend:', err);
    }
    return false;
  };

  const handleSetWorkspace = (_event: Electron.IpcMainInvokeEvent, payload: SetWorkspacePayload): boolean => {
    const zavorthRoot = findZavorthProjectRoot(workspaceRoot);
    const busPath = path.join(zavorthRoot, 'data', 'runtime', 'zavorth-runtime-state-bus.json');
    try {
      if (fs.existsSync(busPath)) {
        const parsed = JSON.parse(fs.readFileSync(busPath, 'utf-8'));
        if (!parsed.state) parsed.state = {};
        parsed.state.workspace = {
          id: payload.workspaceId,
          label: payload.workspaceName,
          kind: 'local',
          path: payload.workspacePath || null,
          confinement: 'runtime-local',
          locked: true,
        };
        parsed.updatedAt = new Date().toISOString();
        fs.writeFileSync(busPath, JSON.stringify(parsed, null, 2), 'utf-8');
        return true;
      }
    } catch (err) {
      console.error('Failed to persist workspace in zavorth backend:', err);
    }
    return false;
  };

  const handleSetPermission = (_event: Electron.IpcMainInvokeEvent, payload: SetPermissionPayload): boolean => {
    const zavorthRoot = findZavorthProjectRoot(workspaceRoot);
    const busPath = path.join(zavorthRoot, 'data', 'runtime', 'zavorth-runtime-state-bus.json');
    try {
      if (fs.existsSync(busPath)) {
        const parsed = JSON.parse(fs.readFileSync(busPath, 'utf-8'));
        if (!parsed.state) parsed.state = {};
        if (!parsed.state.permissionsMatrix) parsed.state.permissionsMatrix = {};
        parsed.state.permissionsMatrix.lastMode = payload.mode;
        parsed.updatedAt = new Date().toISOString();
        fs.writeFileSync(busPath, JSON.stringify(parsed, null, 2), 'utf-8');
        return true;
      }
    } catch (err) {
      console.error('Failed to persist permission in zavorth backend:', err);
    }
    return false;
  };

  const handleDispatchPrompt = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: GatewayPromptDispatchPayload
  ): Promise<{ ok: boolean }> => {
    try {
      await gatewayStreamBridge.dispatchPrompt(payload, {
        onChunk: (chunk) => {
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send(IPC_CHANNELS.AGENT_STREAM_EVENT, chunk);
          }
        },
      });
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

  const handleCancelPrompt = (_event: Electron.IpcMainInvokeEvent, payload: { sessionId: string }): boolean => {
    gatewayStreamBridge.cancel(payload.sessionId);
    return true;
  };

  const handleGetGatewayStatus = (): GatewayStatusPayload => {
    return gatewayStreamBridge.getStatus();
  };

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_INFO, handleGetInfo);
  ipcMain.handle(IPC_CHANNELS.WINDOW_CONTROL, handleWindowControl);
  ipcMain.handle(IPC_CHANNELS.AGENT_DISPATCH_PROMPT, handleDispatchPrompt);
  ipcMain.handle(IPC_CHANNELS.GATEWAY_CANCEL_PROMPT, handleCancelPrompt);
  ipcMain.handle(IPC_CHANNELS.GATEWAY_GET_STATUS, handleGetGatewayStatus);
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

  const cleanupTerminal = registerTerminalBridge(mainWindow);
  const cleanupSessions = registerSessionDatabaseBridge(mainWindow);

  return () => {
    cleanupTerminal();
    cleanupSessions();
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_GET_INFO);
    ipcMain.removeHandler(IPC_CHANNELS.WINDOW_CONTROL);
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
  };
}

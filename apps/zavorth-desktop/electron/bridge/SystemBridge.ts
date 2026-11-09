import { ipcMain, BrowserWindow, dialog, shell } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  IPC_CHANNELS,
  type SystemInfo,
  type WindowControlPayload,
  type ProjectRecord,
  type OpenDirectoryResult,
} from './IpcContracts.js';

const ZAVORTH_CONFIG_DIR = path.join(os.homedir(), '.zavorth');
const PROJECTS_FILE = path.join(ZAVORTH_CONFIG_DIR, 'desktop-projects.json');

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
      if (fs.existsSync(payload.path)) {
        await shell.openPath(payload.path);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_INFO, handleGetInfo);
  ipcMain.handle(IPC_CHANNELS.WINDOW_CONTROL, handleWindowControl);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_LIST_PROJECTS, handleListProjects);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_OPEN_DIALOG, handleOpenDialog);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_ADD_PROJECT, handleAddProject);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT, handleDeleteProject);
  ipcMain.handle(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER, handleOpenExplorer);

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_GET_INFO);
    ipcMain.removeHandler(IPC_CHANNELS.WINDOW_CONTROL);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_LIST_PROJECTS);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_OPEN_DIALOG);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_ADD_PROJECT);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_DELETE_PROJECT);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER);
  };
}

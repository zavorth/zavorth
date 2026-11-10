import { ipcMain, BrowserWindow } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  IPC_CHANNELS,
  type TerminalStartPayload,
  type TerminalStartResult,
  type TerminalWritePayload,
  type TerminalResizePayload,
  type TerminalClosePayload,
} from './IpcContracts.js';

const require = createRequire(import.meta.url);

interface NodePtyInstance {
  readonly pid: number;
  onData(listener: (data: string) => void): { dispose(): void };
  onExit(listener: (e: { exitCode: number }) => void): { dispose(): void };
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(signal?: string): void;
}

interface NodePtyModule {
  spawn(
    file: string,
    args: string[] | string,
    options: {
      name?: string;
      cols?: number;
      rows?: number;
      cwd?: string;
      env?: Record<string, string>;
    }
  ): NodePtyInstance;
}

interface ActiveTerminalSession {
  readonly id: string;
  readonly shell: string;
  readonly cwd: string;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
}

let cachedNodePty: NodePtyModule | null = null;
let ptyLoadAttempted = false;

function loadNodePty(): NodePtyModule | null {
  if (ptyLoadAttempted) {
    return cachedNodePty;
  }
  ptyLoadAttempted = true;

  try {
    cachedNodePty = require('node-pty') as NodePtyModule;
    return cachedNodePty;
  } catch {}

  const candidatePaths = [
    path.resolve(process.cwd(), 'apps/zavorth-desktop-legacy/node_modules/node-pty'),
    path.resolve(process.cwd(), '../zavorth-desktop-legacy/node_modules/node-pty'),
    path.resolve(process.cwd(), 'node_modules/node-pty'),
  ];

  for (const candidate of candidatePaths) {
    try {
      if (fs.existsSync(candidate)) {
        cachedNodePty = require(candidate) as NodePtyModule;
        return cachedNodePty;
      }
    } catch {}
  }

  return null;
}

function resolveHostShell(): { command: string; args: string[]; name: string } {
  const isWin = process.platform === 'win32';

  if (isWin) {
    const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
    const pwshPath = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe');
    const powershellBuiltin = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

    if (fs.existsSync(pwshPath)) {
      return { command: pwshPath, args: ['-NoLogo'], name: 'pwsh' };
    }
    if (fs.existsSync(powershellBuiltin)) {
      return { command: powershellBuiltin, args: ['-NoLogo'], name: 'powershell' };
    }
    return { command: process.env.COMSPEC || 'cmd.exe', args: [], name: 'cmd' };
  }

  const posixCandidates = ['/bin/zsh', '/bin/bash', '/bin/sh'];
  for (const candidate of posixCandidates) {
    if (fs.existsSync(candidate)) {
      return { command: candidate, args: ['-l'], name: path.basename(candidate) };
    }
  }

  return { command: '/bin/sh', args: ['-i'], name: 'sh' };
}

function getSanitizedEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, val] of Object.entries(process.env)) {
    if (typeof val === 'string' && !key.startsWith('npm_')) {
      env[key] = val;
    }
  }

  env.COLORTERM = 'truecolor';
  env.TERM = 'xterm-256color';
  env.TERM_PROGRAM = 'Zavorth';
  env.ZAVORTH_DESKTOP_TERMINAL = '1';

  return env;
}

export function registerTerminalBridge(mainWindow: BrowserWindow): () => void {
  const sessions = new Map<string, ActiveTerminalSession>();

  const handleStart = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalStartPayload = {}
  ): Promise<TerminalStartResult> => {
    const id = crypto.randomUUID();
    const { command, args, name } = resolveHostShell();

    let targetCwd = process.cwd();
    if (payload.cwd && fs.existsSync(payload.cwd)) {
      try {
        const stat = fs.statSync(payload.cwd);
        targetCwd = stat.isDirectory() ? payload.cwd : path.dirname(payload.cwd);
      } catch {}
    }

    const cols = Math.max(10, payload.cols || 80);
    const rows = Math.max(5, payload.rows || 24);
    const env = getSanitizedEnv();
    const nodePty = loadNodePty();

    if (nodePty) {
      try {
        const ptyProc = nodePty.spawn(command, args, {
          name: 'xterm-256color',
          cols,
          rows,
          cwd: targetCwd,
          env,
        });

        ptyProc.onData((data: string) => {
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send(`zavorth:terminal:data:${id}`, data);
          }
        });

        ptyProc.onExit(({ exitCode }) => {
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send(`zavorth:terminal:exit:${id}`, exitCode);
          }
          sessions.delete(id);
        });

        const activeSession: ActiveTerminalSession = {
          id,
          shell: name,
          cwd: targetCwd,
          write: (data: string) => ptyProc.write(data),
          resize: (nextCols: number, nextRows: number) => ptyProc.resize(nextCols, nextRows),
          kill: () => {
            try {
              ptyProc.kill();
            } catch {}
          },
        };

        sessions.set(id, activeSession);
        return { sessionId: id, shell: name, cwd: targetCwd };
      } catch {}
    }

    // Fallback: child_process.spawn streaming session
    const child: ChildProcess = spawn(command, args, {
      cwd: targetCwd,
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    child.stdout?.on('data', (chunk: Buffer) => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send(`zavorth:terminal:data:${id}`, chunk.toString('utf-8'));
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send(`zavorth:terminal:data:${id}`, chunk.toString('utf-8'));
      }
    });

    child.on('close', (exitCode) => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send(`zavorth:terminal:exit:${id}`, exitCode || 0);
      }
      sessions.delete(id);
    });

    const activeSession: ActiveTerminalSession = {
      id,
      shell: name,
      cwd: targetCwd,
      write: (data: string) => {
        if (child.stdin?.writable) {
          child.stdin.write(data);
        }
      },
      resize: () => {},
      kill: () => {
        try {
          child.kill();
        } catch {}
      },
    };

    sessions.set(id, activeSession);
    return { sessionId: id, shell: name, cwd: targetCwd };
  };

  const handleWrite = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalWritePayload
  ): Promise<void> => {
    const session = sessions.get(payload.sessionId);
    if (session) {
      session.write(payload.data);
    }
  };

  const handleResize = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalResizePayload
  ): Promise<void> => {
    const session = sessions.get(payload.sessionId);
    if (session) {
      session.resize(payload.cols, payload.rows);
    }
  };

  const handleClose = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalClosePayload
  ): Promise<void> => {
    const session = sessions.get(payload.sessionId);
    if (session) {
      session.kill();
      sessions.delete(payload.sessionId);
    }
  };

  ipcMain.handle(IPC_CHANNELS.TERMINAL_START, handleStart);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_WRITE, handleWrite);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_RESIZE, handleResize);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_CLOSE, handleClose);

  return () => {
    for (const session of sessions.values()) {
      session.kill();
    }
    sessions.clear();

    ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_START);
    ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_WRITE);
    ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_RESIZE);
    ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_CLOSE);
  };
}

import { BrowserWindow, ipcMain, session, shell, webContents, type DownloadItem, type Rectangle } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { IPC_CHANNELS } from './IpcContracts.js';
import { ideLspService } from '../services/IdeLspService.js';
import { codebaseIndexService } from '../services/CodebaseIndexService.js';
import {
  createGitWorktree,
  listGitWorktrees,
  mergeGitWorktreeBranch,
  removeGitWorktree,
} from '../services/GitWorktreeService.js';

export type BrowserDownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted';

export interface BrowserDownloadRecord {
  readonly id: string;
  readonly fileName: string;
  readonly url: string;
  readonly savePath: string;
  readonly receivedBytes: number;
  readonly totalBytes: number;
  readonly state: BrowserDownloadState;
  readonly updatedAt: number;
}

export interface BrowserCapturePageRequest {
  readonly webContentsId?: number;
  readonly rect?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

export interface BrowserCapturePageResult {
  readonly ok: boolean;
  readonly dataUrl?: string;
  readonly width?: number;
  readonly height?: number;
  readonly fileName?: string;
  readonly error?: string;
}

const MAX_DOWNLOAD_HISTORY = 40;

/**
 * Registers Electron-native Browser Pro capabilities:
 * - Real `will-download` tracking + Open / Show in Folder
 * - Real `<webview>` / region `capturePage()` screenshot capture for chat attachments
 */
export function registerBrowserNativeBridge(mainWindow: BrowserWindow): () => void {
  const downloads = new Map<string, BrowserDownloadRecord>();
  let sequence = 0;

  const listDownloads = (): readonly BrowserDownloadRecord[] =>
    Array.from(downloads.values()).sort((a, b) => b.updatedAt - a.updatedAt);

  const emitUpdate = (record: BrowserDownloadRecord): void => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.BROWSER_DOWNLOAD_UPDATED, record);
    }
  };

  const upsert = (record: BrowserDownloadRecord): void => {
    downloads.set(record.id, record);
    if (downloads.size > MAX_DOWNLOAD_HISTORY) {
      const oldest = Array.from(downloads.values()).sort((a, b) => a.updatedAt - b.updatedAt)[0];
      if (oldest) downloads.delete(oldest.id);
    }
    emitUpdate(record);
  };

  const handleWillDownload = (_event: Electron.Event, item: DownloadItem): void => {
    const id = `dl-${Date.now()}-${++sequence}`;
    const baseRecord = (): BrowserDownloadRecord => ({
      id,
      fileName: item.getFilename() || 'download',
      url: item.getURL(),
      savePath: item.getSavePath() || '',
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      state: 'progressing',
      updatedAt: Date.now(),
    });

    upsert(baseRecord());

    item.on('updated', (_ev, state) => {
      upsert({
        ...baseRecord(),
        state: state === 'interrupted' ? 'interrupted' : 'progressing',
      });
    });

    item.once('done', (_ev, state) => {
      upsert({
        ...baseRecord(),
        state:
          state === 'completed'
            ? 'completed'
            : state === 'cancelled'
              ? 'cancelled'
              : 'interrupted',
      });
    });
  };

  session.defaultSession.on('will-download', handleWillDownload);

  ipcMain.handle(IPC_CHANNELS.BROWSER_DOWNLOADS_LIST, async () => ({
    ok: true,
    downloads: listDownloads(),
  }));

  ipcMain.handle(IPC_CHANNELS.BROWSER_DOWNLOAD_OPEN, async (_ev, payload: { savePath?: string }) => {
    const target = typeof payload?.savePath === 'string' ? payload.savePath.trim() : '';
    if (!target) return { ok: false, error: 'Missing download path.' };
    const err = await shell.openPath(target);
    return err ? { ok: false, error: err } : { ok: true };
  });

  ipcMain.handle(IPC_CHANNELS.BROWSER_DOWNLOAD_REVEAL, async (_ev, payload: { savePath?: string }) => {
    const target = typeof payload?.savePath === 'string' ? payload.savePath.trim() : '';
    if (!target) return { ok: false, error: 'Missing download path.' };
    shell.showItemInFolder(target);
    return { ok: true };
  });

  ipcMain.handle(
    IPC_CHANNELS.BROWSER_CAPTURE_PAGE,
    async (_ev, payload?: BrowserCapturePageRequest): Promise<BrowserCapturePageResult> => {
      try {
        const guest =
          typeof payload?.webContentsId === 'number'
            ? webContents.fromId(payload.webContentsId)
            : null;

        let image: Electron.NativeImage;
        if (guest && !guest.isDestroyed()) {
          image = await guest.capturePage();
        } else if (payload?.rect && payload.rect.width > 0 && payload.rect.height > 0) {
          const rect: Rectangle = {
            x: Math.max(0, Math.round(payload.rect.x)),
            y: Math.max(0, Math.round(payload.rect.y)),
            width: Math.max(1, Math.round(payload.rect.width)),
            height: Math.max(1, Math.round(payload.rect.height)),
          };
          image = await mainWindow.webContents.capturePage(rect);
        } else {
          image = await mainWindow.webContents.capturePage();
        }

        const size = image.getSize();
        const dataUrl = image.toDataURL();
        const fileName = `browser-capture-${Date.now()}.png`;
        return {
          ok: true,
          dataUrl,
          width: size.width,
          height: size.height,
          fileName,
        };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.STUDIO_LAUNCH_STANDALONE_APP,
    async (_ev, payload?: { title?: string; html?: string; width?: number; height?: number }) => {
      const html = typeof payload?.html === 'string' ? payload.html : '';
      if (!html.trim()) return { ok: false, error: 'Cannot launch an empty Studio app.' };
      const title = (typeof payload?.title === 'string' && payload.title.trim()) || 'Zavorth App';
      const win = new BrowserWindow({
        width: Math.max(420, Math.min(1440, Number(payload?.width) || 960)),
        height: Math.max(400, Math.min(1000, Number(payload?.height) || 720)),
        title,
        backgroundColor: '#0d0e11',
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      return { ok: true, windowId: win.id };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.IDE_RUN_DIAGNOSTICS,
    async (_ev, payload?: { readonly workspacePath?: string }) => {
      const cwd = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      if (!cwd || !fs.existsSync(cwd) || !fs.existsSync(path.join(cwd, 'tsconfig.json'))) {
        return { ok: true, diagnostics: [] as readonly unknown[] };
      }
      const tscBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      return new Promise((resolve) => {
        execFile(
          tscBin,
          ['tsc', '--noEmit', '--pretty', 'false'],
          { cwd, timeout: 25_000, maxBuffer: 2 * 1024 * 1024 },
          (_err, stdout, stderr) => {
            const output = `${stdout || ''}\n${stderr || ''}`;
            const parsed: {
              readonly filePath: string;
              readonly line: number;
              readonly col: number;
              readonly severity: 'error' | 'warning';
              readonly code: string;
              readonly message: string;
            }[] = [];
            const linePattern = /^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+(TS\d+):\s+(.+)$/;
            for (const rawLine of output.split(/\r?\n/)) {
              const m = rawLine.trim().match(linePattern);
              if (!m) continue;
              parsed.push({
                filePath: m[1] || '',
                line: Number(m[2]) || 1,
                col: Number(m[3]) || 1,
                severity: m[4] === 'warning' ? 'warning' : 'error',
                code: m[5] || 'TS',
                message: m[6] || '',
              });
              if (parsed.length >= 60) break;
            }
            resolve({ ok: true, diagnostics: parsed });
          },
        );
      });
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.IDE_LSP_STATUS,
    async (_ev, payload?: { readonly workspacePath?: string; readonly languageId?: string }) => {
      const cwd = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      if (!cwd || !fs.existsSync(cwd)) {
        return { available: false, languageId: payload?.languageId || 'typescript', serverCommand: '' };
      }
      return ideLspService.getStatus(cwd, payload?.languageId || 'typescript');
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.IDE_LSP_REQUEST,
    async (
      _ev,
      payload?: {
        readonly method?: 'definition' | 'hover';
        readonly workspacePath?: string;
        readonly filePath?: string;
        readonly content?: string;
        readonly line?: number;
        readonly character?: number;
        readonly languageId?: string;
      },
    ) => {
      const workspacePath = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      const filePath = typeof payload?.filePath === 'string' ? payload.filePath.trim() : '';
      const content = typeof payload?.content === 'string' ? payload.content : '';
      const line = typeof payload?.line === 'number' ? payload.line : 1;
      const character = typeof payload?.character === 'number' ? payload.character : 0;
      const languageId = payload?.languageId || 'typescript';
      if (!workspacePath || !filePath) return { ok: false, result: null };
      if (payload?.method === 'definition') {
        const result = await ideLspService.definition(workspacePath, filePath, content, line, character, languageId);
        return { ok: true, result };
      }
      const result = await ideLspService.hover(workspacePath, filePath, content, line, character, languageId);
      return { ok: true, result };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.IDE_INDEX_BUILD,
    async (_ev, payload?: { readonly workspacePath?: string }) => {
      const cwd = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      if (!cwd || !fs.existsSync(cwd)) {
        return { workspacePath: cwd, fileCount: 0, symbolCount: 0, edgeCount: 0, durationMs: 0 };
      }
      return codebaseIndexService.buildIndex(cwd);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.IDE_INDEX_QUERY,
    async (_ev, payload?: { readonly workspacePath?: string; readonly query?: string; readonly limit?: number }) => {
      const cwd = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      if (!cwd || !fs.existsSync(cwd)) {
        return { symbols: [], files: [], relatedEdges: [] };
      }
      return codebaseIndexService.query(cwd, payload?.query || '', payload?.limit ?? 25);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.WORKSPACE_WORKTREE_LIST,
    async (_ev, payload?: { readonly workspacePath?: string }) => {
      const cwd = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      if (!cwd || !fs.existsSync(cwd)) return { ok: false, worktrees: [] };
      const worktrees = await listGitWorktrees(cwd);
      return { ok: true, worktrees };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.WORKSPACE_WORKTREE_CREATE,
    async (_ev, payload?: { readonly workspacePath?: string; readonly branch?: string }) => {
      const cwd = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      const branch = typeof payload?.branch === 'string' ? payload.branch.trim() : '';
      if (!cwd || !fs.existsSync(cwd)) return { ok: false, message: 'Invalid workspace path' };
      return createGitWorktree(cwd, branch);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.WORKSPACE_WORKTREE_MERGE,
    async (_ev, payload?: { readonly workspacePath?: string; readonly branch?: string }) => {
      const cwd = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      const branch = typeof payload?.branch === 'string' ? payload.branch.trim() : '';
      if (!cwd || !fs.existsSync(cwd)) return { ok: false, message: 'Invalid workspace path' };
      return mergeGitWorktreeBranch(cwd, branch);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.WORKSPACE_WORKTREE_REMOVE,
    async (_ev, payload?: { readonly workspacePath?: string; readonly worktreePath?: string; readonly branch?: string }) => {
      const cwd = typeof payload?.workspacePath === 'string' ? payload.workspacePath.trim() : '';
      const wt = typeof payload?.worktreePath === 'string' ? payload.worktreePath.trim() : '';
      if (!cwd || !wt) return { ok: false, message: 'Invalid worktree parameters' };
      return removeGitWorktree(cwd, wt, payload?.branch);
    },
  );

  return () => {
    ideLspService.shutdownAll();
    session.defaultSession.removeListener('will-download', handleWillDownload);
    ipcMain.removeHandler(IPC_CHANNELS.BROWSER_DOWNLOADS_LIST);
    ipcMain.removeHandler(IPC_CHANNELS.BROWSER_DOWNLOAD_OPEN);
    ipcMain.removeHandler(IPC_CHANNELS.BROWSER_DOWNLOAD_REVEAL);
    ipcMain.removeHandler(IPC_CHANNELS.BROWSER_CAPTURE_PAGE);
    ipcMain.removeHandler(IPC_CHANNELS.STUDIO_LAUNCH_STANDALONE_APP);
    ipcMain.removeHandler(IPC_CHANNELS.IDE_RUN_DIAGNOSTICS);
    ipcMain.removeHandler(IPC_CHANNELS.IDE_LSP_STATUS);
    ipcMain.removeHandler(IPC_CHANNELS.IDE_LSP_REQUEST);
    ipcMain.removeHandler(IPC_CHANNELS.IDE_INDEX_BUILD);
    ipcMain.removeHandler(IPC_CHANNELS.IDE_INDEX_QUERY);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_WORKTREE_LIST);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_WORKTREE_CREATE);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_WORKTREE_MERGE);
    ipcMain.removeHandler(IPC_CHANNELS.WORKSPACE_WORKTREE_REMOVE);
  };
}

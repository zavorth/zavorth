import { ipcMain, BrowserWindow } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  IPC_CHANNELS,
  type SavedSessionRecord,
  type SavedMessageRecord,
  type SessionSavePayload,
  type SessionDeletePayload,
  type SessionUpdateMetaPayload,
} from './IpcContracts.js';

const ZAVORTH_HOME = path.join(os.homedir(), '.zavorth');
const DB_PATH = path.join(ZAVORTH_HOME, 'zavorth_sessions.sqlite');

interface SessionRow {
  readonly id: string;
  readonly project_id: string | null;
  readonly title: string;
  readonly is_pinned: number;
  readonly created_at: number;
  readonly updated_at: number;
  readonly model_id: string | null;
  readonly cwd: string | null;
}

interface MessageRow {
  readonly id: string;
  readonly session_id: string;
  readonly role: string;
  readonly content: string;
  readonly timestamp: number;
  readonly thought_process: string | null;
  readonly tool_calls_json: string | null;
}

function ensureDbDirectory(): void {
  if (!fs.existsSync(ZAVORTH_HOME)) {
    fs.mkdirSync(ZAVORTH_HOME, { recursive: true });
  }
}

function initializeDatabase(): DatabaseSync {
  ensureDbDirectory();
  const db = new DatabaseSync(DB_PATH);

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      project_id TEXT,
      title TEXT NOT NULL,
      is_pinned INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      model_id TEXT,
      cwd TEXT
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      thought_process TEXT,
      tool_calls_json TEXT,
      FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, timestamp ASC);
    CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at DESC);
  `);

  seedIfEmpty(db);
  return db;
}

function seedIfEmpty(db: DatabaseSync): void {
  const countStmt = db.prepare('SELECT COUNT(*) as count FROM sessions');
  const result = countStmt.get() as { count: number } | undefined;

  if (result && result.count > 0) {
    return;
  }

  const insertSession = db.prepare(`
    INSERT INTO sessions (id, project_id, title, is_pinned, created_at, updated_at, model_id, cwd)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMessage = db.prepare(`
    INSERT INTO messages (id, session_id, role, content, timestamp, thought_process, tool_calls_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const now = Date.now();

  const defaultSessions = [
    {
      id: 'pinned-logo',
      projectId: 'dev-workspace',
      title: 'Programe.ai Logo Identity',
      isPinned: 1,
      createdAt: now - 14400000,
      updatedAt: now - 7200000,
      modelId: 'deepseek-v4.1',
      cwd: 'c:\\DEV WORKSPACE',
      messages: [
        {
          id: 'msg-logo-1',
          role: 'user',
          content: 'Review the vector logos in brand assets and suggest SVG optimization for dark theme.',
          timestamp: now - 14400000,
        },
        {
          id: 'msg-logo-2',
          role: 'assistant',
          content: 'Optimized 4 SVG variants: reduced stroke weights to 1.2px, embedded pure CSS custom properties for dark mode `#ededef`, and exported lossless minified paths.',
          timestamp: now - 14300000,
        },
      ],
    },
    {
      id: 'pinned-brain',
      projectId: 'dev-workspace',
      title: 'Brain Architecture',
      isPinned: 1,
      createdAt: now - 10800000,
      updatedAt: now - 3600000,
      modelId: 'deepseek-v4.1',
      cwd: 'c:\\DEV WORKSPACE',
      messages: [
        {
          id: 'msg-brain-1',
          role: 'user',
          content: 'Audit session bus memory isolation and verify IPC message boundaries.',
          timestamp: now - 10800000,
        },
        {
          id: 'msg-brain-2',
          role: 'assistant',
          content: 'Verified NanoStores reactive atom tree. Zero memory leaks across active sessions, atomic IPC communication with electron main process.',
          timestamp: now - 10700000,
        },
      ],
    },
    {
      id: 'pinned-yt',
      projectId: 'dev-workspace',
      title: 'YouTube Manager Agent',
      isPinned: 1,
      createdAt: now - 86400000,
      updatedAt: now - 43200000,
      modelId: 'deepseek-v4.1',
      cwd: 'c:\\DEV WORKSPACE',
      messages: [
        {
          id: 'msg-yt-1',
          role: 'user',
          content: 'Plan YouTube workflow automation for uploading, tagging, and discord announcement dispatch.',
          timestamp: now - 86400000,
        },
        {
          id: 'msg-yt-2',
          role: 'assistant',
          content: 'Drafted pipeline: 1) Video intake & validation, 2) Thumbnail generation, 3) Auto-metadata tagging via LLM, 4) Webhook broadcast to Discord announcements.',
          timestamp: now - 86300000,
        },
      ],
    },
    {
      id: 'sess-ontology',
      projectId: 'dev-workspace',
      title: 'Zavorth Cockpit Ontology...',
      isPinned: 0,
      createdAt: now - 7200000,
      updatedAt: now - 1800000,
      modelId: 'deepseek-v4.1',
      cwd: 'c:\\DEV WORKSPACE',
      messages: [
        {
          id: 'msg-ont-1',
          role: 'user',
          content: 'Map out the core entities of the agent workspace ontology.',
          timestamp: now - 7200000,
        },
        {
          id: 'msg-ont-2',
          role: 'assistant',
          content: 'Ontology established: Projects -> Workspaces -> Sessions -> Turns -> Tools -> Checkpoints.',
          timestamp: now - 7100000,
        },
      ],
    },
    {
      id: 'sess-falta-fazer',
      projectId: 'dev-workspace',
      title: 'FALTA FAZER',
      isPinned: 0,
      createdAt: now - 3600000,
      updatedAt: now - 600000,
      modelId: 'deepseek-v4.1',
      cwd: 'c:\\DEV WORKSPACE',
      messages: [
        {
          id: 'msg-ff-1',
          role: 'user',
          content: 'List remaining desktop parity items: project explorer integration, context menus, and display options.',
          timestamp: now - 3600000,
        },
        {
          id: 'msg-ff-2',
          role: 'assistant',
          content: 'Active item: connecting sidebar project hover actions (`:` and `+`), file explorer shell integration, and sort/filter display options.',
          timestamp: now - 3500000,
        },
      ],
    },
  ];

  for (const s of defaultSessions) {
    insertSession.run(s.id, s.projectId, s.title, s.isPinned, s.createdAt, s.updatedAt, s.modelId, s.cwd);
    for (const m of s.messages) {
      insertMessage.run(m.id, s.id, m.role, m.content, m.timestamp, null, null);
    }
  }
}

export function registerSessionDatabaseBridge(_mainWindow: BrowserWindow): () => void {
  const db = initializeDatabase();

  const handleListAll = async (): Promise<readonly SavedSessionRecord[]> => {
    const sessionRows = db.prepare(`
      SELECT id, project_id, title, is_pinned, created_at, updated_at, model_id, cwd
      FROM sessions
      ORDER BY is_pinned DESC, updated_at DESC
    `).all() as unknown as SessionRow[];

    const getMessagesStmt = db.prepare(`
      SELECT id, session_id, role, content, timestamp, thought_process, tool_calls_json
      FROM messages
      WHERE session_id = ?
      ORDER BY timestamp ASC
    `);

    return sessionRows.map((s): SavedSessionRecord => {
      const msgRows = getMessagesStmt.all(s.id) as unknown as MessageRow[];
      const messages: SavedMessageRecord[] = msgRows.map((m) => ({
        id: m.id,
        sessionId: m.session_id,
        role: (m.role as 'user' | 'assistant' | 'system' | 'tool') || 'user',
        content: m.content,
        timestamp: m.timestamp,
        thoughts: m.thought_process || undefined,
        toolCallsJson: m.tool_calls_json || undefined,
      }));

      return {
        id: s.id,
        projectId: s.project_id || undefined,
        title: s.title,
        isPinned: Boolean(s.is_pinned),
        createdAt: s.created_at,
        updatedAt: s.updated_at,
        modelId: s.model_id || undefined,
        cwd: s.cwd || undefined,
        messages,
      };
    });
  };

  const handleSave = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: SessionSavePayload
  ): Promise<{ success: boolean }> => {
    const s = payload.session;
    const upsertSession = db.prepare(`
      INSERT INTO sessions (id, project_id, title, is_pinned, created_at, updated_at, model_id, cwd)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        project_id = excluded.project_id,
        title = excluded.title,
        is_pinned = excluded.is_pinned,
        updated_at = excluded.updated_at,
        model_id = excluded.model_id,
        cwd = excluded.cwd
    `);

    upsertSession.run(
      s.id,
      s.projectId || null,
      s.title,
      s.isPinned ? 1 : 0,
      s.createdAt,
      s.updatedAt || Date.now(),
      s.modelId || null,
      s.cwd || null
    );

    // Sync messages
    const deleteOldMessages = db.prepare('DELETE FROM messages WHERE session_id = ?');
    deleteOldMessages.run(s.id);

    const insertMessage = db.prepare(`
      INSERT INTO messages (id, session_id, role, content, timestamp, thought_process, tool_calls_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const m of s.messages) {
      insertMessage.run(
        m.id,
        s.id,
        m.role,
        m.content,
        m.timestamp,
        m.thoughts || null,
        m.toolCallsJson || null
      );
    }

    return { success: true };
  };

  const handleDelete = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: SessionDeletePayload
  ): Promise<{ success: boolean }> => {
    const deleteSession = db.prepare('DELETE FROM sessions WHERE id = ?');
    deleteSession.run(payload.sessionId);
    return { success: true };
  };

  const handleUpdateMeta = async (
    _event: Electron.IpcMainInvokeEvent,
    payload: SessionUpdateMetaPayload
  ): Promise<{ success: boolean }> => {
    if (payload.title !== undefined) {
      db.prepare('UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?').run(
        payload.title,
        Date.now(),
        payload.sessionId
      );
    }
    if (payload.isPinned !== undefined) {
      db.prepare('UPDATE sessions SET is_pinned = ?, updated_at = ? WHERE id = ?').run(
        payload.isPinned ? 1 : 0,
        Date.now(),
        payload.sessionId
      );
    }
    if (payload.projectId !== undefined) {
      db.prepare('UPDATE sessions SET project_id = ?, updated_at = ? WHERE id = ?').run(
        payload.projectId,
        Date.now(),
        payload.sessionId
      );
    }
    return { success: true };
  };

  ipcMain.handle(IPC_CHANNELS.SESSION_LIST_ALL, handleListAll);
  ipcMain.handle(IPC_CHANNELS.SESSION_SAVE, handleSave);
  ipcMain.handle(IPC_CHANNELS.SESSION_DELETE, handleDelete);
  ipcMain.handle(IPC_CHANNELS.SESSION_UPDATE_META, handleUpdateMeta);

  return () => {
    try {
      db.close();
    } catch {}

    ipcMain.removeHandler(IPC_CHANNELS.SESSION_LIST_ALL);
    ipcMain.removeHandler(IPC_CHANNELS.SESSION_SAVE);
    ipcMain.removeHandler(IPC_CHANNELS.SESSION_DELETE);
    ipcMain.removeHandler(IPC_CHANNELS.SESSION_UPDATE_META);
  };
}

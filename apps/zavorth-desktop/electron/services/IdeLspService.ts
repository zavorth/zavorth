import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export interface LspPosition {
  readonly line: number;
  readonly character: number;
}

export interface LspLocationResult {
  readonly filePath: string;
  readonly line: number;
  readonly character: number;
}

export interface LspHoverResult {
  readonly contents: string;
}

export interface LspCompletionItem {
  readonly label: string;
  readonly detail?: string;
  readonly insertText?: string;
}

export interface LspWorkspaceEdit {
  readonly filePath: string;
  readonly startLine: number;
  readonly startChar: number;
  readonly endLine: number;
  readonly endChar: number;
  readonly newText: string;
}

export interface LspStatusResult {
  readonly available: boolean;
  readonly languageId: string;
  readonly serverCommand: string;
  readonly reason?: string;
}

interface PendingRpcRequest {
  readonly resolve: (value: unknown) => void;
  readonly reject: (err: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

/**
 * Encodes a JSON-RPC 2.0 payload with the standard LSP Content-Length header.
 */
export function encodeLspMessage(payload: Readonly<Record<string, unknown>>): Buffer {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii');
  return Buffer.concat([header, body]);
}

/**
 * Incremental framing parser for LSP JSON-RPC stdio streams.
 */
export class LspMessageParser {
  private buffer: Buffer = Buffer.alloc(0);

  public push(chunk: Buffer): readonly Readonly<Record<string, unknown>>[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const messages: Readonly<Record<string, unknown>>[] = [];

    while (true) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;

      const headerText = this.buffer.subarray(0, headerEnd).toString('ascii');
      const match = /content-length:\s*(\d+)/i.exec(headerText);
      if (!match?.[1]) {
        // Discard malformed header segment and continue scanning
        this.buffer = this.buffer.subarray(headerEnd + 4);
        continue;
      }

      const contentLength = Number.parseInt(match[1], 10);
      const bodyStart = headerEnd + 4;
      const bodyEnd = bodyStart + contentLength;
      if (this.buffer.length < bodyEnd) break;

      const jsonSlice = this.buffer.subarray(bodyStart, bodyEnd).toString('utf8');
      this.buffer = this.buffer.subarray(bodyEnd);

      try {
        const parsed = JSON.parse(jsonSlice) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          messages.push(parsed as Readonly<Record<string, unknown>>);
        }
      } catch {
        // Ignore malformed JSON frame without crashing the LSP transport
      }
    }

    return messages;
  }
}

interface LspServerSession {
  readonly workspacePath: string;
  readonly languageId: string;
  readonly serverCommand: string;
  readonly proc: ChildProcessWithoutNullStreams;
  readonly parser: LspMessageParser;
  readonly pending: Map<number, PendingRpcRequest>;
  readonly openedVersions: Map<string, number>;
  nextId: number;
  initialized: boolean;
}

function resolveTypeScriptServerBinary(workspacePath: string): { cmd: string; args: string[] } | null {
  const localBin = path.join(
    workspacePath,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'typescript-language-server.cmd' : 'typescript-language-server',
  );
  if (fs.existsSync(localBin)) {
    return { cmd: localBin, args: ['--stdio'] };
  }
  return null;
}

function formatHoverContents(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw)) {
    return raw.map((item) => formatHoverContents(item)).filter(Boolean).join('\n\n').trim();
  }
  if (raw && typeof raw === 'object' && 'value' in raw && typeof raw.value === 'string') {
    return raw.value.trim();
  }
  return '';
}

function extractLocation(raw: unknown): LspLocationResult | null {
  const item = Array.isArray(raw) ? raw[0] : raw;
  if (!item || typeof item !== 'object') return null;
  const record = item as Readonly<Record<string, unknown>>;
  const uri = typeof record.uri === 'string' ? record.uri : typeof record.targetUri === 'string' ? record.targetUri : '';
  const range = (record.range ?? record.targetSelectionRange ?? record.targetRange) as
    | { start?: { line?: number; character?: number } }
    | undefined;
  if (!uri || !range?.start) return null;

  let filePath = uri;
  if (uri.startsWith('file://')) {
    try {
      filePath = fileURLToPath(uri);
    } catch {
      filePath = uri;
    }
  }
  return {
    filePath,
    line: (range.start.line ?? 0) + 1,
    character: (range.start.character ?? 0) + 1,
  };
}

export class IdeLspService {
  private readonly sessions = new Map<string, LspServerSession>();

  private sessionKey(workspacePath: string, languageId: string): string {
    return `${path.resolve(workspacePath)}::${languageId}`;
  }

  public async getStatus(workspacePath: string, languageId = 'typescript'): Promise<LspStatusResult> {
    const resolved = resolveTypeScriptServerBinary(workspacePath);
    if (!resolved) {
      return {
        available: false,
        languageId,
        serverCommand: 'typescript-language-server --stdio',
        reason: 'typescript-language-server binary not found in workspace node_modules/.bin',
      };
    }
    return {
      available: true,
      languageId,
      serverCommand: `${resolved.cmd} ${resolved.args.join(' ')}`,
    };
  }

  private async ensureSession(workspacePath: string, languageId: string): Promise<LspServerSession | null> {
    const key = this.sessionKey(workspacePath, languageId);
    const existing = this.sessions.get(key);
    if (existing && !existing.proc.killed) {
      return existing;
    }

    const resolved = resolveTypeScriptServerBinary(workspacePath);
    if (!resolved) return null;

    const proc = spawn(resolved.cmd, resolved.args, {
      cwd: workspacePath,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });

    const session: LspServerSession = {
      workspacePath,
      languageId,
      serverCommand: resolved.cmd,
      proc,
      parser: new LspMessageParser(),
      pending: new Map(),
      openedVersions: new Map(),
      nextId: 1,
      initialized: false,
    };

    proc.stdout.on('data', (chunk: Buffer) => {
      const messages = session.parser.push(chunk);
      for (const msg of messages) {
        const id = msg.id;
        if (typeof id === 'number' && session.pending.has(id)) {
          const entry = session.pending.get(id)!;
          session.pending.delete(id);
          clearTimeout(entry.timer);
          if ('error' in msg && msg.error && typeof msg.error === 'object') {
            const errObj = msg.error as { message?: string };
            entry.reject(new Error(errObj.message || 'LSP request failed'));
          } else {
            entry.resolve(msg.result);
          }
        }
      }
    });

    proc.on('exit', () => {
      for (const [, req] of session.pending) {
        clearTimeout(req.timer);
        req.reject(new Error('LSP server exited'));
      }
      session.pending.clear();
      this.sessions.delete(key);
    });

    this.sessions.set(key, session);

    try {
      await this.sendRequest(session, 'initialize', {
        processId: process.pid,
        rootUri: pathToFileURL(workspacePath).toString(),
        capabilities: {
          textDocument: {
            hover: { contentFormat: ['plaintext', 'markdown'] },
            definition: { linkSupport: true },
          },
        },
      });
      this.sendNotification(session, 'initialized', {});
      session.initialized = true;
      return session;
    } catch {
      this.stopSession(key);
      return null;
    }
  }

  private sendNotification(
    session: LspServerSession,
    method: string,
    params: Readonly<Record<string, unknown>>,
  ): void {
    const packet = encodeLspMessage({ jsonrpc: '2.0', method, params });
    session.proc.stdin.write(packet);
  }

  private sendRequest(
    session: LspServerSession,
    method: string,
    params: Readonly<Record<string, unknown>>,
    timeoutMs = 4000,
  ): Promise<unknown> {
    const id = session.nextId;
    session.nextId += 1;
    const packet = encodeLspMessage({ jsonrpc: '2.0', id, method, params });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        session.pending.delete(id);
        reject(new Error(`LSP timeout for ${method}`));
      }, timeoutMs);
      session.pending.set(id, { resolve, reject, timer });
      session.proc.stdin.write(packet);
    });
  }

  private syncDocument(
    session: LspServerSession,
    filePath: string,
    content: string,
    languageId: string,
  ): string {
    const uri = pathToFileURL(filePath).toString();
    const prevVersion = session.openedVersions.get(uri);
    if (prevVersion === undefined) {
      session.openedVersions.set(uri, 1);
      this.sendNotification(session, 'textDocument/didOpen', {
        textDocument: { uri, languageId, version: 1, text: content },
      });
    } else {
      const nextVersion = prevVersion + 1;
      session.openedVersions.set(uri, nextVersion);
      this.sendNotification(session, 'textDocument/didChange', {
        textDocument: { uri, version: nextVersion },
        contentChanges: [{ text: content }],
      });
    }
    return uri;
  }

  public async definition(
    workspacePath: string,
    filePath: string,
    content: string,
    line: number,
    character: number,
    languageId = 'typescript',
  ): Promise<LspLocationResult | null> {
    const session = await this.ensureSession(workspacePath, languageId);
    if (!session) return null;
    const uri = this.syncDocument(session, filePath, content, languageId);
    const result = await this.sendRequest(session, 'textDocument/definition', {
      textDocument: { uri },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character) },
    });
    return extractLocation(result);
  }

  public async hover(
    workspacePath: string,
    filePath: string,
    content: string,
    line: number,
    character: number,
    languageId = 'typescript',
  ): Promise<LspHoverResult | null> {
    const session = await this.ensureSession(workspacePath, languageId);
    if (!session) return null;
    const uri = this.syncDocument(session, filePath, content, languageId);
    const result = await this.sendRequest(session, 'textDocument/hover', {
      textDocument: { uri },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character) },
    });
    if (!result || typeof result !== 'object' || !('contents' in result)) return null;
    const contents = formatHoverContents((result as { contents: unknown }).contents);
    return contents ? { contents } : null;
  }

  public async completion(
    workspacePath: string,
    filePath: string,
    content: string,
    line: number,
    character: number,
    languageId = 'typescript',
  ): Promise<readonly LspCompletionItem[]> {
    const session = await this.ensureSession(workspacePath, languageId);
    if (!session) return [];
    const uri = this.syncDocument(session, filePath, content, languageId);
    const result = await this.sendRequest(session, 'textDocument/completion', {
      textDocument: { uri },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character) },
    });
    const rawItems = Array.isArray(result)
      ? result
      : result && typeof result === 'object' && 'items' in result && Array.isArray(result.items)
      ? result.items
      : [];
    return rawItems
      .filter((it): it is Readonly<Record<string, unknown>> => Boolean(it && typeof it === 'object'))
      .slice(0, 40)
      .map((it) => ({
        label: typeof it.label === 'string' ? it.label : '',
        detail: typeof it.detail === 'string' ? it.detail : undefined,
        insertText: typeof it.insertText === 'string' ? it.insertText : undefined,
      }))
      .filter((it) => it.label.length > 0);
  }

  public async references(
    workspacePath: string,
    filePath: string,
    content: string,
    line: number,
    character: number,
    languageId = 'typescript',
  ): Promise<readonly LspLocationResult[]> {
    const session = await this.ensureSession(workspacePath, languageId);
    if (!session) return [];
    const uri = this.syncDocument(session, filePath, content, languageId);
    const result = await this.sendRequest(session, 'textDocument/references', {
      textDocument: { uri },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character) },
      context: { includeDeclaration: true },
    });
    if (!Array.isArray(result)) return [];
    const out: LspLocationResult[] = [];
    for (const item of result.slice(0, 50)) {
      const loc = extractLocation(item);
      if (loc) out.push(loc);
    }
    return out;
  }

  public async rename(
    workspacePath: string,
    filePath: string,
    content: string,
    line: number,
    character: number,
    newName: string,
    languageId = 'typescript',
  ): Promise<readonly LspWorkspaceEdit[]> {
    const trimmed = newName.trim();
    if (!trimmed) return [];
    const session = await this.ensureSession(workspacePath, languageId);
    if (!session) return [];
    const uri = this.syncDocument(session, filePath, content, languageId);
    const result = await this.sendRequest(session, 'textDocument/rename', {
      textDocument: { uri },
      position: { line: Math.max(0, line - 1), character: Math.max(0, character) },
      newName: trimmed,
    });
    if (!result || typeof result !== 'object' || !('changes' in result)) return [];
    const changes = (result as { changes?: Record<string, readonly unknown[]> }).changes;
    if (!changes || typeof changes !== 'object') return [];
    const edits: LspWorkspaceEdit[] = [];
    for (const [editUri, list] of Object.entries(changes)) {
      if (!Array.isArray(list)) continue;
      let targetPath = editUri;
      if (editUri.startsWith('file://')) {
        try {
          targetPath = fileURLToPath(editUri);
        } catch {
          targetPath = editUri;
        }
      }
      for (const rawEdit of list) {
        if (!rawEdit || typeof rawEdit !== 'object') continue;
        const rec = rawEdit as {
          range?: { start?: { line?: number; character?: number }; end?: { line?: number; character?: number } };
          newText?: string;
        };
        if (!rec.range?.start || !rec.range?.end || typeof rec.newText !== 'string') continue;
        edits.push({
          filePath: targetPath,
          startLine: (rec.range.start.line ?? 0) + 1,
          startChar: rec.range.start.character ?? 0,
          endLine: (rec.range.end.line ?? 0) + 1,
          endChar: rec.range.end.character ?? 0,
          newText: rec.newText,
        });
      }
    }
    return edits;
  }

  private stopSession(key: string): void {
    const session = this.sessions.get(key);
    if (!session) return;
    this.sessions.delete(key);
    try {
      session.proc.kill();
    } catch {
      // ignore teardown errors
    }
  }

  public shutdownAll(): void {
    for (const key of [...this.sessions.keys()]) {
      this.stopSession(key);
    }
  }
}

export const ideLspService = new IdeLspService();

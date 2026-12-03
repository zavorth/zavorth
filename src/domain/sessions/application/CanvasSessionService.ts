import { CanvasPreviewServer } from '../../surface/application/CanvasPreviewServer.js';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CanvasAttemptSnapshot,
  CanvasAttemptUsage,
  CanvasEgressEvent,
  CanvasFileSnapshot,
  CanvasPreviewDiagnostics,
  CanvasSessionSnapshot,
  ExecutionEngineId,
} from '../../../contracts/runtime/ExecutionEngineContract.js';

import { GlassBoxTraceService } from '../../observability/application/GlassBoxTraceService.js';
import { StaticHtmlRuntime } from '../../surface/design/StaticHtmlRuntime.js';
import { SandboxProcessRuntime } from '../../surface/design/SandboxProcessRuntime.js';
import { resolvePreviewRuntime } from '../../../contracts/design/PreviewRuntimeContract.js';
import type { PreviewRuntimeHandle } from '../../../contracts/design/PreviewRuntimeContract.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type {
ZavorthSpeculativeAttempt,
  ZavorthSpeculativeAutonomyResult,
} from '../../execution/autonomy/ZavorthSpeculativeAutonomyService.js';

export type CanvasSessionCreateInput = {
  sessionId?: string;
  engineId?: ExecutionEngineId;
  designMode?: 'draft' | 'review' | 'publish';
  sandboxRunId?: string | null;
  files?: CanvasFileSnapshot[];
  diffs?: string[];
  logs?: string[];
  summary?: string;
  usage?: CanvasAttemptUsage;
  metadata?: Record<string, unknown>;
  sessionMetadata?: Record<string, unknown>;
};

export type CanvasAttemptCreateInput = {
  sessionId: string;
  sandboxRunId?: string | null;
  files?: CanvasFileSnapshot[];
  diffs?: string[];
  logs?: string[];
  summary?: string;
  status?: CanvasAttemptSnapshot['status'];
  usage?: CanvasAttemptUsage;
  metadata?: Record<string, unknown>;
};

export type CanvasSessionServiceOptions = {
  storageDir?: string;
  enablePersistence?: boolean;
};

/**
 * Marks an attempt whose files came from the designed starter, not from an
 * operator or an agent. Studio reads this marker and shows an empty state.
 */
export const CANVAS_SEEDED_ATTEMPT_METADATA_KEY = 'zavorth.canvas.seeded';

export function isSeededCanvasAttempt(attempt: CanvasAttemptSnapshot): boolean {
  return attempt.metadata?.[CANVAS_SEEDED_ATTEMPT_METADATA_KEY] === true;
}

function withSeedMarker(
  metadata: Record<string, unknown> | undefined,
  seeded: boolean,
): Record<string, unknown> | undefined {
  if (!metadata && !seeded) return undefined;
  const next: Record<string, unknown> = { ...(metadata ?? {}) };
  delete next[CANVAS_SEEDED_ATTEMPT_METADATA_KEY];
  if (seeded) next[CANVAS_SEEDED_ATTEMPT_METADATA_KEY] = true;
  return next;
}

function defaultFiles(): CanvasFileSnapshot[] {
  return [{
    path: 'index.html',
    mimeType: 'text/html',
    content: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Z-Canvas</title></head>
<body style="margin:0;font-family:system-ui;background:#07140f;color:#effaf3;display:grid;place-items:center;min-height:100vh">
  <main style="max-width:640px;padding:32px;text-align:center">
    <p style="color:#00e88f;text-transform:uppercase;letter-spacing:.12em;font-size:12px">Sandbox preview</p>
    <h1>Z-Canvas is ready</h1>
    <p>Sandbox attempts, diffs and logs appear here before anything can touch the host workspace.</p>
  </main>
</body>
</html>`,
  }];
}

function mimeForSnapshot(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.html' || extension === '.htm') return 'text/html';
  if (extension === '.css') return 'text/css';
  if (extension === '.js' || extension === '.mjs') return 'text/javascript';
  if (extension === '.json') return 'application/json';
  if (extension === '.svg') return 'image/svg+xml';
  if (extension === '.md') return 'text/markdown';
  return 'text/plain';
}

/**
 * Maps a canvas language token (e.g. 'html', 'typescript', 'markdown') to a
 * snapshot MIME type. Returns null for unknown tokens so callers keep the
 * file's existing mimeType instead of downgrading it to a wrong guess.
 */
function mimeForLanguageToken(token: string): string | null {
  const normalized = token.trim().toLowerCase();
  if (normalized === 'html' || normalized === 'htm') return 'text/html';
  if (normalized === 'css') return 'text/css';
  if (['javascript', 'js', 'jsx', 'mjs', 'typescript', 'ts', 'tsx'].includes(normalized)) {
    return 'text/javascript';
  }
  if (normalized === 'json') return 'application/json';
  if (normalized === 'svg') return 'image/svg+xml';
  if (normalized === 'md' || normalized === 'markdown') return 'text/markdown';
  return null;
}

const SENSITIVE_CANVAS_FILE_PATTERN = /(^|\/)(\.env(?:\.|$)|\.ssh|\.aws|\.gnupg|secrets.*|credentials.*|private[-_]?key|id_rsa|id_ed25519)(\/|$)/i;

function isInside(parent: string, child: string): boolean {
  const resolvedParent = path.resolve(parent);
  const resolvedChild = path.resolve(child);
  const comparableParent = process.platform === 'win32' ? resolvedParent.toLowerCase() : resolvedParent;
  const comparableChild = process.platform === 'win32' ? resolvedChild.toLowerCase() : resolvedChild;
  const relative = path.relative(comparableParent, comparableChild);
  return relative === '' || (!!relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

function statusFromSpeculative(status: ZavorthSpeculativeAttempt['status']): CanvasAttemptSnapshot['status'] {
  if (status === 'needs_correction') return 'needs-correction';
  return status;
}

export class CanvasSessionService {
  private readonly sessions = new Map<string, CanvasSessionSnapshot>();
  private readonly visualArtifactEvents = new EventEmitter();
  private readonly storageDir: string;
  private readonly enablePersistence: boolean;
  private readonly staticPreviewRuntime: StaticHtmlRuntime;
  private readonly sandboxPreviewRuntime: SandboxProcessRuntime;

  public constructor(
    private readonly previewServer: CanvasPreviewServer = new CanvasPreviewServer(),
    private readonly trace: GlassBoxTraceService = new GlassBoxTraceService(),
    options?: CanvasSessionServiceOptions,
  ) {
    this.staticPreviewRuntime = new StaticHtmlRuntime(this.previewServer);
    this.sandboxPreviewRuntime = new SandboxProcessRuntime();
    this.storageDir = options?.storageDir
      ? path.resolve(options.storageDir)
      : path.resolve(process.cwd(), 'data', 'runtime', 'canvas-sessions');
    this.enablePersistence = options?.enablePersistence ?? true;
    if (this.enablePersistence) {
      this.loadSessionsFromDisk();
    }
  }

  
  public mergeSessionMetadata(sessionId: string, metadata: Record<string, unknown>): CanvasSessionSnapshot | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    const merged: CanvasSessionSnapshot = {
      ...session,
      metadata: {
        ...(session.metadata || {}),
        ...metadata,
      },
      updatedAt: new Date().toISOString(),
    };
    this.sessions.set(sessionId, merged);
    this.persistSession(merged);
    return merged;
  }

  public list(): CanvasSessionSnapshot[] {
    return Array.from(this.sessions.values());
  }

  /** Reads a session without the create-on-miss behaviour of getOrCreate. */
  public find(sessionId: string): CanvasSessionSnapshot | null {
    return this.sessions.get(sessionId) ?? null;
  }

  public async getOrCreate(sessionId?: string | null): Promise<CanvasSessionSnapshot> {
    if (sessionId && this.sessions.has(sessionId)) {
      return this.sessions.get(sessionId) as CanvasSessionSnapshot;
    }
    if (sessionId) {
      return this.create({ sessionId, engineId: 'lite' });
    }
    const latest = this.list()
      .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))[0];
    if (latest) return latest;
    return this.create({ engineId: 'lite' });
  }

  public async create(input: CanvasSessionCreateInput = {}): Promise<CanvasSessionSnapshot> {
    const sessionId = input.sessionId || `canvas:${randomUUID()}`;
    const now = new Date().toISOString();
    const seeded = !input.files || input.files.length === 0;
    const attempt = this.createAttemptSnapshot({
      round: 1,
      sandboxRunId: input.sandboxRunId ?? null,
      files: seeded ? defaultFiles() : input.files!,
      diffs: input.diffs ?? [],
      logs: input.logs ?? ['Canvas session created.'],
      summary: input.summary ?? 'Initial sandbox preview',
      status: 'ready',
      usage: input.usage,
      metadata: input.metadata,
      seeded,
    });

    const snapshot: CanvasSessionSnapshot = {
      sessionId,
      engineId: input.engineId ?? 'lite',
      designMode: input.designMode ?? 'draft',
      sandboxRunId: input.sandboxRunId ?? null,
      attempts: [attempt],
      activeAttemptId: attempt.id,
      files: attempt.files,
      diffs: attempt.diffs,
      logs: attempt.logs,
      previewUrl: null,
      egressEvents: [],
      createdAt: now,
      updatedAt: now,
      metadata: input.metadata ?? input.sessionMetadata ?? {},
    };
    this.sessions.set(sessionId, snapshot);
    await this.refreshPreview(snapshot);
    this.persistSession(snapshot);
    this.trace.append({
      kind: 'canvas',
      title: 'Canvas session created',
      detail: `${snapshot.engineId} canvas session is ready with one sandbox attempt.`,
      engineId: snapshot.engineId,
      status: 'success',
      metadata: { sessionId },
    });
    return snapshot;
  }

  public async createFromSpeculativeAutonomyResult(
    result: ZavorthSpeculativeAutonomyResult,
    engineId: ExecutionEngineId = 'shield',
  ): Promise<CanvasSessionSnapshot> {
    const sessionId = `canvas:${randomUUID()}`;
    const now = new Date().toISOString();
    const attempts = result.attempts.length > 0
      ? result.attempts.map((attempt) => {
        const workspaceAllowed = this.isAttemptWorkspaceAllowed(result, attempt.sandboxWorkspace);
        const files = workspaceAllowed ? this.readAttemptFiles(attempt) : [];
        const seeded = files.length === 0;
        return this.createAttemptSnapshot({
          id: `attempt:${attempt.id}`,
          round: attempt.round,
          sandboxRunId: result.id,
          sandboxWorkspace: attempt.sandboxWorkspace,
          files: seeded ? defaultFiles() : files,
          diffs: attempt.diffText ? [attempt.diffText] : [],
          logs: workspaceAllowed
            ? this.renderAttemptLogs(attempt)
            : [`Sandbox workspace was outside the recorded run root and was not exposed: ${attempt.id}`],
          summary: attempt.summary || `Sandbox attempt ${attempt.round}`,
          status: statusFromSpeculative(attempt.status),
          seeded,
        });
      })
      : [this.createAttemptSnapshot({
        round: 1,
        sandboxRunId: result.id,
        sandboxWorkspace: result.runRoot,
        files: defaultFiles(),
        diffs: [],
        logs: [result.summary],
        summary: result.summary || 'Speculative sandbox prepared',
        status: statusFromSpeculative(result.status),
        seeded: true,
      })];

    const finalAttemptId = result.finalAttempt ? `attempt:${result.finalAttempt.id}`
      : attempts[attempts.length - 1]?.id ?? null;
    const activeAttemptId = attempts.some((attempt) => attempt.id === finalAttemptId)
      ? finalAttemptId
      : attempts[0]?.id ?? null;
    const active = attempts.find((attempt) => attempt.id === activeAttemptId) ?? attempts[0];
    const snapshot: CanvasSessionSnapshot = {
      sessionId,
      engineId,
      sandboxRunId: result.id,
      attempts,
      activeAttemptId,
      files: active?.files ?? defaultFiles(),
      diffs: active?.diffs ?? [],
      logs: active?.logs ?? [result.summary],
      previewUrl: null,
      egressEvents: [],
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(sessionId, snapshot);
    await this.refreshPreview(snapshot);
    this.persistSession(snapshot);
    this.trace.append({
      kind: 'canvas',
      title: 'Speculative sandbox synced to Canvas',
      detail: `${attempts.length} sandbox attempt${attempts.length === 1 ? '' : 's'} are available in Z-Canvas.`,
      engineId,
      status: result.status === 'approved' ? 'success' : (result.status === 'blocked' ? 'blocked' : 'warning'),
      metadata: {
        sessionId,
        sandboxRunId: result.id,
        status: result.status,
        attemptCount: attempts.length,
      },
    });
    return snapshot;
  }

  public async addAttempt(input: CanvasAttemptCreateInput): Promise<CanvasSessionSnapshot | null> {
    const session = this.sessions.get(input.sessionId);
    if (!session) return null;
    const seeded = !input.files || input.files.length === 0;
    const attempt = this.createAttemptSnapshot({
      round: session.attempts.length + 1,
      sandboxRunId: input.sandboxRunId ?? session.sandboxRunId,
      files: seeded ? defaultFiles() : input.files!,
      diffs: input.diffs ?? [],
      logs: input.logs ?? ['Sandbox attempt recorded.'],
      summary: input.summary ?? `Sandbox attempt ${session.attempts.length + 1}`,
      status: input.status ?? 'ready',
      usage: input.usage,
      metadata: input.metadata,
      seeded,
    });
    session.attempts.push(attempt);
    session.activeAttemptId = attempt.id;
    session.sandboxRunId = input.sandboxRunId ?? session.sandboxRunId;
    session.updatedAt = new Date().toISOString();
    await this.refreshPreview(session);
    this.persistSession(session);
    return session;
  }

  public async selectAttempt(sessionId: string, attemptId: string): Promise<CanvasSessionSnapshot | null> {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    const attempt = session.attempts.find((candidate) => candidate.id === attemptId);
    if (!attempt) return null;
    session.activeAttemptId = attempt.id;
    session.updatedAt = new Date().toISOString();
    await this.refreshPreview(session);
    this.persistSession(session);
    this.trace.append({
      kind: 'canvas',
      title: 'Canvas attempt selected',
      detail: `Attempt ${attempt.round} is now active.`,
      engineId: session.engineId,
      status: 'info',
      metadata: { sessionId, attemptId },
    });
    return session;
  }

  /**
   * Updates the active attempt's document content in the canonical canvas
   * session store (the JSON-disk persistSession path — the same store every
   * other mutation uses). The edited code lands on the requested file when
   * one is named, otherwise on the primary file (index.html when present,
   * else the first file; an attempt with no files materializes one). Returns
   * the updated snapshot, or null when there is no attempt or the named file
   * does not exist.
   */
  public async updateActiveAttemptContent(
    sessionId: string,
    input: { code: string; language?: string; filePath?: string },
  ): Promise<CanvasSessionSnapshot | null> {
    const session = this.sessions.get(sessionId) || await this.getOrCreate(sessionId);
    const active = session.attempts.find((attempt) => attempt.id === session.activeAttemptId) ?? null;
    if (!active) return null;

    const files = [...active.files];
    const language = typeof input.language === 'string' ? input.language.trim() : '';
    const mimeType = language ? mimeForLanguageToken(language) : null;
    const requestedPath = typeof input.filePath === 'string' ? input.filePath.trim() : '';
    if (files.length === 0 && !requestedPath) {
      files.push({
        path: 'index.html',
        content: input.code,
        mimeType: mimeType ?? 'text/html',
      });
    } else {
      const requestedIndex = requestedPath
        ? files.findIndex((file) => file.path === requestedPath)
        : -1;
      if (requestedPath && requestedIndex < 0) return null;
      const primaryIndex = files.findIndex((file) => /(^|\/)index\.html?$/i.test(file.path));
      const targetIndex = requestedIndex >= 0 ? requestedIndex : primaryIndex >= 0 ? primaryIndex : 0;
      const previous = files[targetIndex]!;
      files[targetIndex] = {
        ...previous,
        content: input.code,
        ...(mimeType ? { mimeType } : {}),
      };
    }

    active.files = files;
    active.metadata = withSeedMarker(active.metadata, false);
    session.updatedAt = new Date().toISOString();
    await this.refreshPreview(session);
    this.persistSession(session);
    this.trace.append({
      kind: 'canvas',
      title: 'Canvas document updated',
      detail: 'Active attempt document content saved to the canonical session store.',
      engineId: session.engineId,
      status: 'info',
      metadata: { sessionId, attemptId: active.id },
    });
    return session;
  }

  public async setDesignMode(
    sessionId: string,
    mode: 'draft' | 'review' | 'publish',
  ): Promise<CanvasSessionSnapshot | null> {
    const session = this.sessions.get(sessionId) || await this.getOrCreate(sessionId);
    if (!session) return null;
    session.designMode = mode;
    session.updatedAt = new Date().toISOString();
    this.persistSession(session);
    this.trace.append({
      kind: 'canvas',
      title: 'Canvas design mode updated',
      detail: `Mode changed to ${mode}.`,
      engineId: session.engineId,
      status: 'info',
      metadata: { sessionId, designMode: mode },
    });
    return session;
  }

  /**
   * Persists an agent-emitted visual artifact as a dedicated attempt (the
   * document travels as a JSON file on the attempt) and notifies listeners
   * on the session-scoped artifact channel.
   */
  public recordVisualArtifact(
    sessionId: string,
    input: { title: string; kind: string; document: Record<string, unknown> },
  ): { attemptId: string; sessionId: string; title: string; kind: string; document: Record<string, unknown> } | null {
    const session = this.sessions.get(sessionId) || null;
    if (!session) return null;
    const attemptId = `artifact-${randomUUID().slice(0, 8)}`;
    session.attempts.unshift({
      id: attemptId,
      round: session.attempts.length + 1,
      status: 'ready',
      summary: `Visual artifact: ${input.title} (${input.kind})`,
      sandboxWorkspace: null,
      files: [{
        path: `artifacts/${attemptId}.canvas.json`,
        mimeType: 'application/json',
        content: JSON.stringify(input.document, null, 2),
      }],
      diffs: [],
      logs: [],
      previewUrl: null,
      createdAt: new Date().toISOString(),
      metadata: { visualArtifact: true, kind: input.kind, title: input.title },
    });
    session.activeAttemptId = attemptId;
    session.updatedAt = new Date().toISOString();
    this.persistSession(session);
    this.visualArtifactEvents.emit('visual-artifact', {
      sessionId,
      attemptId,
      title: input.title,
      kind: input.kind,
      document: input.document,
    });
    this.trace.append({
      kind: 'canvas',
      title: 'Visual artifact emitted',
      detail: `${input.kind}: ${input.title}`,
      engineId: session.engineId,
      status: 'info',
      metadata: { sessionId, attemptId, kind: input.kind },
    });
    return { attemptId, sessionId, title: input.title, kind: input.kind, document: input.document };
  }

  /** Subscribes to session-scoped visual-artifact emissions. Returns an unsubscriber. */
  public onVisualArtifact(
    listener: (event: {
      sessionId: string;
      attemptId: string;
      title: string;
      kind: string;
      document: Record<string, unknown>;
    }) => void,
  ): () => void {
    this.visualArtifactEvents.on('visual-artifact', listener);
    return () => {
      this.visualArtifactEvents.off('visual-artifact', listener);
    };
  }

  /** Latest agent-emitted visual artifact for a session (newest first), or null. */
  public getLatestVisualArtifact(
    sessionId: string,
  ): { attemptId: string; title: string; kind: string; document: Record<string, unknown> } | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    for (const attempt of session.attempts) {
      const marker = attempt.metadata?.visualArtifact as boolean | undefined;
      if (marker !== true) continue;
      const file = attempt.files.find((candidate) => candidate.path.startsWith('artifacts/'));
      if (!file) continue;
      try {
        const metadata = attempt.metadata as { kind?: string; title?: string };
        return {
          attemptId: attempt.id,
          title: metadata.title ?? attempt.summary ?? 'Visual artifact',
          kind: metadata.kind ?? 'document',
          document: JSON.parse(file.content) as Record<string, unknown>,
        };
      } catch {
        continue;
      }
    }
    return null;
  }

  public recordEgress(sessionId: string, event: CanvasEgressEvent): CanvasSessionSnapshot | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    session.egressEvents.unshift(event);
    session.updatedAt = new Date().toISOString();
    this.persistSession(session);
    this.trace.append({
      kind: 'egress-blocked',
      title: 'Canvas egress blocked',
      detail: event.reason,
      engineId: session.engineId,
      status: 'blocked',
      metadata: { sessionId, url: event.url },
    });
    return session;
  }

  public delete(sessionId: string): boolean {
    const deleted = this.sessions.delete(sessionId);
    if (this.enablePersistence) {
      try {
        const filePath = this.filePathForSession(sessionId);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (error: unknown) {
        logger.warn(`[Canvas Session] Failed to delete session file for ${sessionId}`, error);
      }
    }
    return deleted;
  }

  public diagnostics(): {
    sessions: number;
    preview: CanvasPreviewDiagnostics;
  } {
    return {
      sessions: this.sessions.size,
      preview: this.previewServer.getDiagnostics(),
    };
  }

  public async dispose(): Promise<void> {
    await this.sandboxPreviewRuntime.stopAll();
    await this.previewServer.stop();
  }

  private loadSessionsFromDisk(): void {
    try {
      if (!fs.existsSync(this.storageDir)) {
        fs.mkdirSync(this.storageDir, { recursive: true });
        return;
      }
      const fileNames = fs.readdirSync(this.storageDir);
      for (const fileName of fileNames) {
        if (!fileName.endsWith('.json')) continue;
        const filePath = path.join(this.storageDir, fileName);
        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const parsed = JSON.parse(content) as CanvasSessionSnapshot;
          if (parsed && typeof parsed.sessionId === 'string' && Array.isArray(parsed.attempts)) {
            this.sessions.set(parsed.sessionId, parsed);
          }
        } catch (fileError: unknown) {
          logger.warn(`[Canvas Session] Failed to load session from ${fileName}`, fileError);
        }
      }
    } catch (error: unknown) {
      logger.warn('[Canvas Session] Failed to initialize storage directory', error);
    }
  }

  private filePathForSession(sessionId: string): string {
    const safeName = sessionId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.storageDir, `${safeName}.json`);
  }

  private persistSession(session: CanvasSessionSnapshot): void {
    if (!this.enablePersistence) return;
    try {
      if (!fs.existsSync(this.storageDir)) {
        fs.mkdirSync(this.storageDir, { recursive: true });
      }
      const filePath = this.filePathForSession(session.sessionId);
      const tempPath = `${filePath}.${randomUUID().slice(0, 8)}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(session, null, 2), 'utf8');
      fs.renameSync(tempPath, filePath);
    } catch (error: unknown) {
      logger.warn(`[Canvas Session] Failed to persist session ${session.sessionId} to disk`, error);
    }
  }

  private createAttemptSnapshot(input: {
    id?: string;
    round: number;
    sandboxRunId: string | null;
    sandboxWorkspace?: string | null;
    files: CanvasFileSnapshot[];
    diffs: string[];
    logs: string[];
    summary: string;
    status: CanvasAttemptSnapshot['status'];
    usage?: CanvasAttemptUsage;
    metadata?: Record<string, unknown>;
    seeded: boolean;
  }): CanvasAttemptSnapshot {
    return {
      id: input.id ?? `attempt:${randomUUID()}`,
      round: input.round,
      status: input.status,
      summary: input.summary,
      sandboxWorkspace: input.sandboxWorkspace ?? (input.sandboxRunId ? `sandbox:${input.sandboxRunId}` : null),
      files: input.files,
      diffs: input.diffs,
      logs: input.logs,
      previewUrl: null,
      usage: input.usage,
      metadata: withSeedMarker(input.metadata, input.seeded),
      createdAt: new Date().toISOString(),
    };
  }

  private async refreshPreview(session: CanvasSessionSnapshot): Promise<void> {
    const active = session.attempts.find((attempt) => attempt.id === session.activeAttemptId) ?? session.attempts[0];
    if (!active) return;
    session.files = active.files;
    session.diffs = active.diffs;
    session.logs = active.logs;
    const runtimeSelection = resolvePreviewRuntime(session);
    this.trace.append({
      kind: 'canvas',
      title: 'Preview runtime selected',
      detail: `Serving the canvas session over the ${runtimeSelection.kind} preview runtime (${runtimeSelection.reason}).`,
      engineId: session.engineId,
      status: 'info',
      metadata: { sessionId: session.sessionId, runtimeKind: runtimeSelection.kind },
    });
    // Invariant: every wired tier is served by its own adapter; unknown
    // tiers fail loud instead of silently degrading to a weaker runtime.
    let runtimeHandle: PreviewRuntimeHandle;
    if (runtimeSelection.kind === 'sandbox-process') {
      runtimeHandle = await this.sandboxPreviewRuntime.start({ session });
    } else if (runtimeSelection.kind === 'static-html') {
      runtimeHandle = await this.staticPreviewRuntime.start({ session });
    } else {
      throw new Error(`Preview runtime tier is not wired yet: ${runtimeSelection.kind}`);
    }
    session.previewUrl = runtimeHandle.url;
    active.previewUrl = runtimeSelection.kind === 'sandbox-process'
      ? runtimeHandle.url
      : this.previewServer.getAttemptUrl(session.sessionId, active.id);
  }

  private readAttemptFiles(attempt: ZavorthSpeculativeAttempt): CanvasFileSnapshot[] {
    const sandboxRoot = path.resolve(attempt.sandboxWorkspace);
    const files: CanvasFileSnapshot[] = [];
    for (const touchedFile of attempt.touchedFiles.slice(0, 32)) {
      const relativePath = String(touchedFile || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!relativePath || relativePath.includes('..')) continue;
      if (SENSITIVE_CANVAS_FILE_PATTERN.test(relativePath)) continue;
      const absolutePath = path.resolve(sandboxRoot, relativePath);
      if (!isInside(sandboxRoot, absolutePath)) continue;
      try {
        const stats = fs.statSync(absolutePath);
        if (!stats.isFile() || stats.size > 256 * 1024) continue;
        files.push({
          path: relativePath,
          content: fs.readFileSync(absolutePath, 'utf8'),
          mimeType: mimeForSnapshot(relativePath),
        });
      } catch (error: unknown) {// The sandbox may report a touched file that was removed by a failed attempt.
      logger.warn('[Canvas Session] filesystem operation failed', error);
    }
    }
    return files;
  }

  private isAttemptWorkspaceAllowed(
    result: ZavorthSpeculativeAutonomyResult,
    sandboxWorkspace: string,
  ): boolean {
    const runRoot = path.resolve(result.runRoot || result.workspaceRoot);
    const sandboxRoot = path.resolve(sandboxWorkspace);
    return isInside(runRoot, sandboxRoot);
  }

  private renderAttemptLogs(attempt: ZavorthSpeculativeAttempt): string[] {
    const logs = [
      attempt.summary,
      ...attempt.validationResults.map((result) => {
        const detail = result.stderr || result.stdout || `exit ${result.exitCode ?? 'n/a'}`;
        return `${result.status}: ${result.command} (${result.durationMs}ms) ${detail}`.slice(0, 600);
      }),
      ...attempt.blockedReasons.map((reason) => `blocked: ${reason}`),
      ...attempt.critic.findings.map((finding) => `${finding.severity}: ${finding.summary}`),
    ].filter((value) => String(value || '').trim());
    return logs.length > 0 ? logs : ['Sandbox attempt recorded.'];
  }
}

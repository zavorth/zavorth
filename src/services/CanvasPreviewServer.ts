import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type {
  CanvasAttemptSnapshot,
  CanvasFileSnapshot,
  CanvasPreviewDiagnostics,
  CanvasSessionSnapshot,
} from '../contracts/ExecutionEngineContract';
import { CanvasEgressGuardService } from './CanvasEgressGuardService';
import { DesignSelectionBridge } from './design/DesignSelectionBridge';
import { getDefaultCanvasShareLinkService } from './design/CanvasShareLinkService';
import { logger } from '../logger.js';

type PreviewRecord = {
  session: CanvasSessionSnapshot;
  updatedAt: number;
};

export type CanvasPreviewServerOptions = {
  ttlMs?: number;
  maxSessions?: number;
  now?: () => number;
};

export type CanvasHmrPatch = {
  sessionId?: string;
  attemptId?: string;
  round?: number;
  tokens?: Record<string, string>;
  html?: string;
  reload?: boolean;
  type?: string;
  targetSelector?: string;
  stableId?: string | null;
  newText?: string;
  styles?: Record<string, unknown>;
  tokenMutations?: Record<string, string>;
  timestamp?: number;
  [key: string]: unknown;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function mimeFor(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.html' || extension === '.htm') return 'text/html; charset=utf-8';
  if (extension === '.css') return 'text/css; charset=utf-8';
  if (extension === '.js' || extension === '.mjs') return 'text/javascript; charset=utf-8';
  if (extension === '.json') return 'application/json; charset=utf-8';
  if (extension === '.svg') return 'image/svg+xml; charset=utf-8';
  if (extension === '.png') return 'image/png';
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg';
  return 'text/plain; charset=utf-8';
}

export class CanvasPreviewServer {
  private server: http.Server | null = null;
  private baseUrl: string | null = null;
  private readonly sessions = new Map<string, PreviewRecord>();
  private readonly sseClients = new Map<string, Set<http.ServerResponse>>();
  private readonly patchDebounceTimers = new Map<string, NodeJS.Timeout>();
  private readonly pendingPatches = new Map<string, CanvasHmrPatch>();
  private readonly ttlMs: number;
  private readonly maxSessions: number;
  private readonly now: () => number;

  public constructor(
    private readonly egressGuard = new CanvasEgressGuardService(),
    options: CanvasPreviewServerOptions = {},
  ) {
    this.ttlMs = Math.max(5_000, options.ttlMs ?? 30 * 60_000);
    this.maxSessions = Math.max(1, options.maxSessions ?? 20);
    this.now = options.now ?? (() => Date.now());
  }

  public async registerSession(snapshot: CanvasSessionSnapshot): Promise<string | null> {
    await this.ensureStarted();
    this.pruneExpired();
    this.sessions.set(snapshot.sessionId, {
      session: snapshot,
      updatedAt: this.now(),
    });
    this.enforceSessionLimit();
    return this.getAttemptUrl(snapshot.sessionId, snapshot.activeAttemptId);
  }

  public getAttemptUrl(sessionId: string, attemptId: string | null): string | null {
    if (!this.baseUrl || !attemptId) return null;
    return `${this.baseUrl}/session/${encodeURIComponent(sessionId)}/attempt/${encodeURIComponent(attemptId)}/`;
  }

  public getPreviewUrl(sessionId: string, attemptId?: string | null): string | null {
    return this.getAttemptUrl(sessionId, attemptId || null);
  }

  public getVariantUrl(sessionId: string, variantId: string): string | null {
    if (!this.baseUrl) return null;
    return `${this.baseUrl}/session/${encodeURIComponent(sessionId)}/variant/${encodeURIComponent(variantId)}/`;
  }

  public getEventsUrl(sessionId: string): string | null {
    if (!this.baseUrl) return null;
    return `${this.baseUrl}/session/${encodeURIComponent(sessionId)}/events`;
  }

  public broadcastPatch(
    sessionId: string,
    patch: CanvasHmrPatch,
    options?: { immediate?: boolean; debounceMs?: number },
  ): number {
    if (options?.immediate) {
      const existingTimer = this.patchDebounceTimers.get(sessionId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        this.patchDebounceTimers.delete(sessionId);
      }
      const pending = this.pendingPatches.get(sessionId);
      this.pendingPatches.delete(sessionId);
      const merged = pending ? this.mergePatches(pending, patch) : patch;
      return this.dispatchPatchImmediately(sessionId, merged);
    }

    const previousPending = this.pendingPatches.get(sessionId);
    const merged = previousPending ? this.mergePatches(previousPending, patch) : patch;
    this.pendingPatches.set(sessionId, merged);

    const existingTimer = this.patchDebounceTimers.get(sessionId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const debounceMs = Math.max(1, options?.debounceMs ?? 50);
    const timer = setTimeout(() => {
      this.patchDebounceTimers.delete(sessionId);
      const toFlush = this.pendingPatches.get(sessionId);
      if (toFlush) {
        this.pendingPatches.delete(sessionId);
        this.dispatchPatchImmediately(sessionId, toFlush);
      }
    }, debounceMs);

    if (timer.unref) {
      timer.unref();
    }
    this.patchDebounceTimers.set(sessionId, timer);
    return 1;
  }

  public flushPendingPatches(sessionId?: string): number {
    if (sessionId) {
      const timer = this.patchDebounceTimers.get(sessionId);
      if (timer) {
        clearTimeout(timer);
        this.patchDebounceTimers.delete(sessionId);
      }
      const pending = this.pendingPatches.get(sessionId);
      if (pending) {
        this.pendingPatches.delete(sessionId);
        return this.dispatchPatchImmediately(sessionId, pending);
      }
      return 0;
    }

    let flushed = 0;
    for (const [sid, timer] of this.patchDebounceTimers.entries()) {
      clearTimeout(timer);
      const pending = this.pendingPatches.get(sid);
      if (pending) {
        this.pendingPatches.delete(sid);
        this.dispatchPatchImmediately(sid, pending);
        flushed++;
      }
    }
    this.patchDebounceTimers.clear();
    this.pendingPatches.clear();
    return flushed;
  }

  private mergePatches(base: CanvasHmrPatch, incoming: CanvasHmrPatch): CanvasHmrPatch {
    return {
      ...base,
      ...incoming,
      tokens: { ...(base.tokens || {}), ...(incoming.tokens || {}) },
      tokenMutations: { ...(base.tokenMutations || {}), ...(incoming.tokenMutations || {}) },
      styles: { ...(base.styles || {}), ...(incoming.styles || {}) },
      timestamp: incoming.timestamp ?? Date.now(),
    };
  }

  private dispatchPatchImmediately(sessionId: string, patch: CanvasHmrPatch): number {
    const clients = this.sseClients.get(sessionId);
    if (!clients || clients.size === 0) return 0;
    const payload = JSON.stringify({ ...patch, timestamp: patch.timestamp ?? Date.now() });
    const message = `event: canvas:patch\ndata: ${payload}\n\n`;
    let delivered = 0;
    for (const client of clients) {
      try {
        client.write(message);
        delivered++;
      } catch (error: unknown) {
        logger.debug('[CanvasPreviewServer] Failed to write HMR patch to SSE client, removing client', {
          sessionId,
          error: error instanceof Error ? error.message : String(error),
        });
        clients.delete(client);
      }
    }
    return delivered;
  }

  public broadcastTokens(sessionId: string, tokens: Record<string, string>): number {
    const clients = this.sseClients.get(sessionId);
    if (!clients || clients.size === 0) return 0;
    const payload = JSON.stringify({ tokens, timestamp: Date.now() });
    const message = `event: canvas:tokens\ndata: ${payload}\n\n`;
    let delivered = 0;
    for (const client of clients) {
      try {
        client.write(message);
        delivered++;
      } catch (error: unknown) {
        logger.debug('[CanvasPreviewServer] Failed to write tokens to SSE client, removing client', {
          sessionId,
          error: error instanceof Error ? error.message : String(error),
        });
        clients.delete(client);
      }
    }
    return delivered;
  }

  public async stop(): Promise<void> {
    for (const [, timer] of this.patchDebounceTimers.entries()) {
      clearTimeout(timer);
    }
    this.patchDebounceTimers.clear();
    this.pendingPatches.clear();

    for (const [, clients] of this.sseClients.entries()) {
      for (const client of clients) {
        try {
          client.end();
        } catch (error: unknown) {
          logger.debug('[CanvasPreviewServer] Error closing SSE client on server stop', {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }
    this.sseClients.clear();

    if (!this.server) return;
    const server = this.server;
    this.server = null;
    this.baseUrl = null;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  public getDiagnostics(): CanvasPreviewDiagnostics {
    this.pruneExpired();
    return {
      running: Boolean(this.server && this.baseUrl),
      baseUrl: this.baseUrl,
      sessionCount: this.sessions.size,
      ttlMs: this.ttlMs,
      maxSessions: this.maxSessions,
    };
  }

  public getBaseUrl(): string | null {
    return this.baseUrl;
  }

  private async ensureStarted(): Promise<void> {
    if (this.server && this.baseUrl) return;
    this.server = http.createServer((request, response) => this.handle(request, response));
    await new Promise<void>((resolve, reject) => {
      this.server?.once('error', reject);
      this.server?.listen(0, '127.0.0.1', () => resolve());
    });
    const address = this.server.address() as AddressInfo;
    this.baseUrl = `http://127.0.0.1:${address.port}`;
  }

  private handle(request: http.IncomingMessage, response: http.ServerResponse): void {
    this.pruneExpired();
    const rawUrl = request.url || '/';
    const url = new URL(rawUrl, this.baseUrl || 'http://127.0.0.1');

    const sseMatch = /^\/session\/([^/]+)\/events\/?$/.exec(url.pathname);
    if (sseMatch) {
      const sessionId = decodeURIComponent(sseMatch[1]);
      this.handleSseConnection(sessionId, request, response);
      return;
    }

    const variantMatch = /^\/session\/([^/]+)\/variant\/([^/]+)\/?(.*)$/.exec(url.pathname);
    if (variantMatch) {
      const sessionId = decodeURIComponent(variantMatch[1]);
      const variantId = decodeURIComponent(variantMatch[2]);
      const assetPath = decodeURIComponent(variantMatch[3] || '');
      const session = this.sessions.get(sessionId)?.session;
      if (!session) {
        this.respond(response, 404, 'text/plain; charset=utf-8', 'Canvas session not found.');
        return;
      }
      const attempt = session.attempts.find(
        (candidate) => candidate.metadata?.variantId === variantId || candidate.id === variantId,
      ) || session.attempts[session.attempts.length - 1];
      if (!attempt) {
        this.respond(response, 404, 'text/plain; charset=utf-8', 'Canvas variant attempt not found.');
        return;
      }
      this.serveAttempt(response, sessionId, attempt, assetPath);
      return;
    }

    const shareMatch = /^\/(?:session\/([^/]+)\/)?share\/([^/]+)\/?(.*)$/.exec(url.pathname);
    if (shareMatch) {
      const token = decodeURIComponent(shareMatch[2]);
      const assetPath = decodeURIComponent(shareMatch[3] || '');
      this.handleShareAccess(token, assetPath, response);
      return;
    }

    const match = /^\/session\/([^/]+)\/attempt\/([^/]+)\/?(.*)$/.exec(url.pathname);
    if (!match) {
      this.respond(response, 404, 'text/plain; charset=utf-8', 'Z-Canvas preview route not found.');
      return;
    }

    const sessionId = decodeURIComponent(match[1]);
    const attemptId = decodeURIComponent(match[2]);
    const assetPath = decodeURIComponent(match[3] || '');
    const session = this.sessions.get(sessionId)?.session;
    const attempt = session?.attempts.find((candidate) => candidate.id === attemptId);
    if (!session || !attempt) {
      this.respond(response, 404, 'text/plain; charset=utf-8', 'Canvas attempt not found.');
      return;
    }

    this.serveAttempt(response, sessionId, attempt, assetPath);
  }

  private handleShareAccess(
    token: string,
    assetPath: string,
    response: http.ServerResponse,
  ): void {
    const shareService = getDefaultCanvasShareLinkService();
    const validation = shareService.validateAccess(token, 'view');
    if (!validation.allowed || !validation.link) {
      this.respond(
        response,
        403,
        'text/html; charset=utf-8',
        this.renderExpiredShareHtml(validation.reason || 'This share link has expired or is no longer valid.'),
      );
      return;
    }

    const link = validation.link;
    const session = this.sessions.get(link.sessionId)?.session;
    if (!session) {
      this.respond(response, 404, 'text/plain; charset=utf-8', 'Canvas session for share link not found.');
      return;
    }

    const attempt =
      session.attempts.find((candidate) => candidate.metadata?.variantId === link.variantId || candidate.id === link.attemptId) ||
      session.attempts[session.attempts.length - 1];

    if (!attempt) {
      this.respond(response, 404, 'text/plain; charset=utf-8', 'Canvas attempt for share link not found.');
      return;
    }

    this.serveAttempt(response, link.sessionId, attempt, assetPath);
  }

  private serveAttempt(
    response: http.ServerResponse,
    sessionId: string,
    attempt: CanvasAttemptSnapshot,
    assetPath: string,
  ): void {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', [
      "default-src 'self' data: blob:",
      "connect-src 'self'",
      "img-src 'self' data: blob:",
      "media-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self' 'unsafe-inline'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-src 'none'",
      "frame-ancestors 'self' http://127.0.0.1:* http://localhost:*",
    ].join('; '));

    if (!assetPath) {
      this.respond(response, 200, 'text/html; charset=utf-8', this.renderAttemptHtml(sessionId, attempt));
      return;
    }

    const file = this.findSafeFile(attempt.files, assetPath);
    if (!file) {
      this.respond(response, 404, 'text/plain; charset=utf-8', 'Canvas asset not found.');
      return;
    }
    this.respond(response, 200, mimeFor(file.path), file.content);
  }

  private handleSseConnection(sessionId: string, request: http.IncomingMessage, response: http.ServerResponse): void {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    });

    let clients = this.sseClients.get(sessionId);
    if (!clients) {
      clients = new Set();
      this.sseClients.set(sessionId, clients);
    }
    clients.add(response);

    response.write(`event: connected\ndata: ${JSON.stringify({ sessionId, connectedAt: new Date().toISOString() })}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        response.write(': ping\n\n');
      } catch (error: unknown) {
        logger.debug('[CanvasPreviewServer] SSE ping failed, clearing heartbeat interval', {
          sessionId,
          error: error instanceof Error ? error.message : String(error),
        });
        clearInterval(heartbeat);
      }
    }, 15000);

    request.on('close', () => {
      clearInterval(heartbeat);
      const currentClients = this.sseClients.get(sessionId);
      if (currentClients) {
        currentClients.delete(response);
        if (currentClients.size === 0) {
          this.sseClients.delete(sessionId);
        }
      }
    });
  }

  public getHmrClientScript(sessionId: string): string {
    return `(() => {
  if (window.__zvHmrInitialized) return;
  window.__zvHmrInitialized = true;
  const currentSessionId = ${JSON.stringify(sessionId)};

  function applyTokens(tokens) {
    if (!tokens || typeof tokens !== 'object') return;
    for (const [key, val] of Object.entries(tokens)) {
      if (typeof val === 'string') {
        const varName = key.startsWith('--') ? key : ('--zv-' + key.replace(/\\./g, '-'));
        document.documentElement.style.setProperty(varName, val);
      }
    }
  }

  try {
    const sseUrl = '/session/' + encodeURIComponent(currentSessionId) + '/events';
    const evtSource = new EventSource(sseUrl);

    evtSource.addEventListener('canvas:tokens', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.tokens) applyTokens(data.tokens);
      } catch (err) {
        console.debug('[Zavorth HMR tokens]', err);
      }
    });

    evtSource.addEventListener('canvas:patch', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.tokens) applyTokens(data.tokens);
        if (data.reload) {
          window.location.reload();
          return;
        }
        if (data.html && typeof data.html === 'string') {
          const parser = new DOMParser();
          const doc = parser.parseFromString(data.html, 'text/html');
          if (doc.body) {
            document.body.innerHTML = doc.body.innerHTML;
          }
        }
      } catch (err) {
        console.debug('[Zavorth HMR patch]', err);
      }
    });
  } catch (err) {
    console.debug('[Zavorth HMR init]', err);
  }

  window.addEventListener('message', (e) => {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'zavorth:design:tweak-tokens') {
      applyTokens(e.data.tokens);
    }
  });

  window.__zvHmr = {
    applyTokens,
  };
})();`;
  }

  private findSafeFile(files: CanvasFileSnapshot[], requested: string): CanvasFileSnapshot | null {
    const normalized = requested.replace(/^\/+/, '').replace(/\\/g, '/');
    if (normalized.includes('..')) return null;
    return files.find((file) => file.path.replace(/\\/g, '/') === normalized) ?? null;
  }

  private renderAttemptHtml(sessionId: string, attempt: CanvasAttemptSnapshot): string {
    const guard = `<script>${this.egressGuard.guardScript(sessionId)}</script>`;
    const selectionBridge = `<script>${DesignSelectionBridge.getClientScript({
      sessionId,
      attemptId: attempt.id,
      round: attempt.round,
    })}</script>`;
    const hmrClient = `<script>${this.getHmrClientScript(sessionId)}</script>`;
    const injectedScripts = `${guard}\n${selectionBridge}\n${hmrClient}`;

    const index = attempt.files.find((file) => /(^|\/)index\.html?$/i.test(file.path));
    if (index) {
      return /<head(\s[^>]*)?>/i.test(index.content)
        ? index.content.replace(/<head(\s[^>]*)?>/i, (match) => `${match}${injectedScripts}`)
        : `${injectedScripts}${index.content}`;
    }

    const fileList = attempt.files.map((file) => `<li><code>${escapeHtml(file.path)}</code></li>`).join('');
    const logs = attempt.logs.map((log) => `<li>${escapeHtml(log)}</li>`).join('');
    return `<!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width,initial-scale=1">
          ${injectedScripts}
          <style>
            body{margin:0;font:15px system-ui;background:#07140f;color:#eef8f2;padding:32px}
            code{color:#00e88f} .card{border:1px solid rgba(0,232,143,.18);border-radius:16px;padding:20px;background:rgba(255,255,255,.04)}
          </style>
        </head>
        <body>
          <div class="card">
            <p>Z-Canvas sandbox preview</p>
            <h1>${escapeHtml(attempt.summary)}</h1>
            <h2>Files</h2><ul>${fileList || '<li>No files yet</li>'}</ul>
            <h2>Logs</h2><ul>${logs || '<li>No logs yet</li>'}</ul>
          </div>
        </body>
      </html>`;
  }

  private renderExpiredShareHtml(reason: string): string {
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Zavorth Studio — Session Expired</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        background: #07140f;
        color: #effaf3;
        font-family: system-ui, -apple-system, sans-serif;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        box-sizing: border-box;
      }
      .card {
        max-width: 440px;
        width: 100%;
        background: rgba(13, 36, 27, 0.85);
        border: 1px solid rgba(0, 232, 143, 0.2);
        border-radius: 20px;
        padding: 32px 28px;
        text-align: center;
        box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5);
      }
      .badge {
        display: inline-block;
        padding: 4px 12px;
        background: rgba(245, 158, 11, 0.15);
        color: #f59e0b;
        border: 1px solid rgba(245, 158, 11, 0.3);
        border-radius: 9999px;
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        margin-bottom: 16px;
      }
      h1 {
        margin: 0 0 12px;
        font-size: 22px;
        font-weight: 700;
      }
      p {
        margin: 0 0 20px;
        font-size: 14px;
        color: #8ba697;
        line-height: 1.5;
      }
      .hint {
        padding: 12px 16px;
        background: rgba(255, 255, 255, 0.04);
        border-radius: 12px;
        font-size: 13px;
        color: #6ee7b7;
      }
      code {
        color: #00e88f;
        background: rgba(0, 232, 143, 0.1);
        padding: 2px 6px;
        border-radius: 4px;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">Session Notice</div>
      <h1>Prototype Link Expired</h1>
      <p>${escapeHtml(reason)}</p>
      <div class="hint">
        Use <code>/studio preview</code> in your messaging channel to generate a fresh link.
      </div>
    </div>
  </body>
</html>`;
  }

  private respond(response: http.ServerResponse, statusCode: number, contentType: string, body: string): void {
    response.statusCode = statusCode;
    response.setHeader('Content-Type', contentType);
    response.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    response.setHeader('Pragma', 'no-cache');
    response.setHeader('Expires', '0');
    response.end(body);
  }

  private pruneExpired(): void {
    const threshold = this.now() - this.ttlMs;
    for (const [sessionId, record] of this.sessions.entries()) {
      if (record.updatedAt < threshold) {
        this.sessions.delete(sessionId);
        const clients = this.sseClients.get(sessionId);
        if (clients) {
          for (const client of clients) {
            try {
              client.end();
            } catch (error: unknown) {
              logger.debug('[CanvasPreviewServer] Failed to end expired SSE client', {
                sessionId,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }
          this.sseClients.delete(sessionId);
        }
      }
    }
  }

  private enforceSessionLimit(): void {
    if (this.sessions.size <= this.maxSessions) return;
    const oldest = Array.from(this.sessions.entries())
      .sort((a, b) => a[1].updatedAt - b[1].updatedAt);
    for (const [sessionId] of oldest.slice(0, this.sessions.size - this.maxSessions)) {
      this.sessions.delete(sessionId);
      const clients = this.sseClients.get(sessionId);
      if (clients) {
        for (const client of clients) {
          try {
            client.end();
          } catch (error: unknown) {
            logger.debug('[CanvasPreviewServer] Failed to end evicted SSE client', {
              sessionId,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }
        this.sseClients.delete(sessionId);
      }
    }
  }
}

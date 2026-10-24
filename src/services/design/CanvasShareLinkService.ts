import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  CanvasShareLink,
  CanvasSharePermission,
  CreateShareLinkInput,
  ShareAccessValidationResult,
} from '../../contracts/design/CanvasShareLinkContract.js';
import type { GlassBoxTraceService } from '../GlassBoxTraceService.js';
import type { CanvasSessionService } from '../CanvasSessionService.js';
import type { CanvasPreviewServer } from '../CanvasPreviewServer.js';
import { getRuntimeEngineApiState } from '../RuntimeEngineApiStateService.js';
import { logger } from '../../logger.js';

export interface CanvasShareLinkServiceOptions {
  readonly sessionService?: CanvasSessionService;
  readonly previewServer?: CanvasPreviewServer;
  readonly traceService?: GlassBoxTraceService;
  readonly storageDir?: string;
  readonly enablePersistence?: boolean;
}

const DEFAULT_SHARE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export class CanvasShareLinkService {
  private readonly sessionService: CanvasSessionService;
  private readonly previewServer: CanvasPreviewServer;
  private readonly traceService?: GlassBoxTraceService;
  private readonly links = new Map<string, CanvasShareLink>();
  private readonly storageFile: string | null;
  private readonly enablePersistence: boolean;

  public constructor(options?: CanvasShareLinkServiceOptions) {
    const apiState = getRuntimeEngineApiState();
    this.sessionService = options?.sessionService ?? apiState.canvasSessions;
    this.previewServer = options?.previewServer ?? apiState.canvasPreviewServer;
    this.traceService = options?.traceService ?? apiState.trace;

    const baseDir = options?.storageDir
      ? path.resolve(options.storageDir)
      : path.resolve(process.cwd(), 'data', 'runtime', 'canvas-sessions');

    this.enablePersistence = options?.enablePersistence ?? true;
    this.storageFile = this.enablePersistence ? path.join(baseDir, 'share-links.json') : null;

    this.loadFromDisk();
  }

  public async createShareLink(input: CreateShareLinkInput): Promise<CanvasShareLink> {
    const session = await this.sessionService.getOrCreate(input.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Cannot create share link: canvas session "${input.sessionId}" not found.`);
    }

    const attempt =
      session.attempts.find((a) => a.id === (input.attemptId || session.activeAttemptId)) ||
      session.attempts[session.attempts.length - 1]!;

    const token = `zvsh_${crypto.randomBytes(16).toString('hex')}`;
    const ttlMs = input.ttlMs && input.ttlMs > 0 ? input.ttlMs : DEFAULT_SHARE_TTL_MS;
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + ttlMs).toISOString();

    const baseUrl = this.previewServer.getBaseUrl ? this.previewServer.getBaseUrl() : 'http://127.0.0.1:4040';
    const shareableUrl = `${baseUrl}/session/${session.sessionId}/share/${token}`;

    const link: CanvasShareLink = {
      token,
      sessionId: session.sessionId,
      attemptId: attempt.id,
      variantId: input.variantId,
      permission: input.permission || 'view',
      shareableUrl,
      createdBy: input.createdBy || 'user',
      createdAt,
      expiresAt,
      revoked: false,
      accessCount: 0,
    };

    this.links.set(token, link);
    this.persistToDisk();

    if (this.traceService) {
      this.traceService.append({
        kind: 'canvas',
        title: 'Canvas share link created',
        detail: `Share link generated with "${link.permission}" tier for session ${session.sessionId}.`,
        engineId: session.engineId || 'shield',
        status: 'success',
        metadata: {
          token,
          sessionId: session.sessionId,
          attemptId: attempt.id,
          permission: link.permission,
          expiresAt,
        },
      });
    }

    return link;
  }

  public getShareLink(token: string): CanvasShareLink | null {
    const cleanToken = token.trim();
    const link = this.links.get(cleanToken);
    if (!link) return null;

    if (link.revoked || isExpired(link.expiresAt, Date.now())) {
      return null;
    }

    return link;
  }

  public validateAccess(
    token: string,
    requiredPermission: CanvasSharePermission = 'view',
  ): ShareAccessValidationResult {
    const cleanToken = token.trim();
    const link = this.links.get(cleanToken);

    if (!link) {
      return { allowed: false, reason: 'Share token not found.' };
    }

    if (link.revoked) {
      return { allowed: false, reason: 'Share token has been revoked.' };
    }

    if (isExpired(link.expiresAt, Date.now())) {
      return { allowed: false, reason: 'Share token has expired.' };
    }

    if (requiredPermission === 'comment' && link.permission !== 'comment') {
      return { allowed: false, reason: 'Share token does not grant comment permissions.' };
    }

    const updatedLink: CanvasShareLink = {
      ...link,
      accessCount: link.accessCount + 1,
      lastAccessedAt: new Date().toISOString(),
    };

    this.links.set(cleanToken, updatedLink);
    this.persistToDisk();

    return { allowed: true, link: updatedLink };
  }

  public revokeShareLink(token: string): boolean {
    const cleanToken = token.trim();
    const link = this.links.get(cleanToken);
    if (!link || link.revoked) return false;

    const updated: CanvasShareLink = {
      ...link,
      revoked: true,
    };

    this.links.set(cleanToken, updated);
    this.persistToDisk();

    if (this.traceService) {
      this.traceService.append({
        kind: 'canvas',
        title: 'Canvas share link revoked',
        detail: `Revoked share token ${cleanToken}.`,
        engineId: 'shield',
        status: 'warning',
        metadata: { token: cleanToken, sessionId: link.sessionId },
      });
    }

    return true;
  }

  public listShareLinks(sessionId?: string): readonly CanvasShareLink[] {
    const all = Array.from(this.links.values());
    if (!sessionId) return all;
    return all.filter((l) => l.sessionId === sessionId);
  }

  private loadFromDisk(): void {
    if (!this.storageFile || !fs.existsSync(this.storageFile)) return;

    try {
      const data = fs.readFileSync(this.storageFile, 'utf8');
      const records = JSON.parse(data) as Array<CanvasShareLink | (Omit<CanvasShareLink, 'expiresAt'> & { expiresAt: null })>;
      if (Array.isArray(records)) {
        for (const item of records) {
          if (item?.token) {
            // Legacy non-expiring links fail closed when loaded under the restored TTL policy.
            const normalized: CanvasShareLink = item.expiresAt === null
              ? { ...item, expiresAt: new Date(0).toISOString(), revoked: true }
              : item;
            this.links.set(normalized.token, normalized);
          }
        }
      }
    } catch (err: unknown) {
      logger.warn('[CanvasShareLinkService] Failed to load share links from disk', err);
    }
  }

  private persistToDisk(): void {
    if (!this.storageFile) return;

    try {
      const dir = path.dirname(this.storageFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tempFile = `${this.storageFile}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(Array.from(this.links.values()), null, 2), 'utf8');
      fs.renameSync(tempFile, this.storageFile);
    } catch (err: unknown) {
      logger.warn('[CanvasShareLinkService] Failed to persist share links to disk', err);
    }
  }
}

function isExpired(expiresAt: string, now: number): boolean {
  const expiration = Date.parse(expiresAt);
  return !Number.isFinite(expiration) || now > expiration;
}

let defaultShareLinkService: CanvasShareLinkService | null = null;

export function getDefaultCanvasShareLinkService(): CanvasShareLinkService {
  if (!defaultShareLinkService) {
    defaultShareLinkService = new CanvasShareLinkService();
  }
  return defaultShareLinkService;
}

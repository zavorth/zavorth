import {
  StudioActorSchema,
  StudioShareRecordSchema,
  StudioShareRequestSchema,
  type StudioActor,
  type StudioContextTarget,
  type StudioShareRecord,
  type StudioShareRequest,
  type StudioPermissionRole,
} from '../../studio/contracts/StudioContracts.js';
import type { CanvasShareLinkService } from '../design/CanvasShareLinkService.js';
import type { CanvasSessionService } from '../../sessions/application/CanvasSessionService.js';

const DESIGN_ITEM_PREFIX = 'design:';
const SHARE_ID_PREFIX = 'studio-share:';
const DEFAULT_SHARE_TTL_MS = 30 * 60 * 1000;

export interface CanvasStudioShareDependencies {
  readonly sessions: Pick<CanvasSessionService, 'list'>;
  readonly links: Pick<CanvasShareLinkService, 'createShareLink' | 'getShareLink' | 'revokeShareLink'>;
  readonly authorize: (actor: StudioActor, target: StudioContextTarget, requiredRole: StudioPermissionRole) => Promise<void>;
  readonly now?: () => Date;
}

export interface CreatedStudioShare {
  readonly record: StudioShareRecord;
  readonly url: string;
}

export class CanvasStudioShareService {
  private readonly now: () => Date;

  public constructor(private readonly dependencies: CanvasStudioShareDependencies) {
    this.now = dependencies.now ?? (() => new Date());
  }

  public async create(rawRequest: StudioShareRequest): Promise<CreatedStudioShare> {
    const request = StudioShareRequestSchema.parse(rawRequest);
    if (request.audience.kind !== 'link') {
      throw new Error('Canvas preview sharing currently supports capability links; identified-user grants require a directory adapter.');
    }
    const actor = StudioActorSchema.parse(request.createdBy);
    const target = this.resolvePreviewTarget(request);
    await this.dependencies.authorize(actor, target, 'editor');

    const session = this.dependencies.sessions.list().find((candidate) => candidate.sessionId === target.sessionId);
    if (!session || !session.attempts.some((attempt) => attempt.id === target.revisionId)) {
      throw new Error('The selected Studio preview revision no longer exists.');
    }

    const ttlMs = resolveTtl(request.expiresAt, this.now());
    const link = await this.dependencies.links.createShareLink({
      sessionId: target.sessionId,
      attemptId: target.revisionId,
      variantId: target.revisionId,
      permission: request.permission,
      ttlMs,
      createdBy: actor.actorId,
    });
    const record = StudioShareRecordSchema.parse({
      ...request,
      expiresAt: link.expiresAt,
      id: shareIdFromToken(link.token),
      createdAt: link.createdAt,
      revokedAt: null,
    });

    return { record, url: link.shareableUrl };
  }

  public async revoke(shareId: string, actor: StudioActor): Promise<boolean> {
    const validatedActor = StudioActorSchema.parse(actor);
    const token = tokenFromShareId(shareId);
    const link = this.dependencies.links.getShareLink(token);
    if (!link) {
      return false;
    }

    const session = this.dependencies.sessions.list().find((candidate) => candidate.sessionId === link.sessionId);
    const spaceId = session?.metadata?.studioSpaceId;
    if (typeof spaceId !== 'string') return false;
    const target: StudioContextTarget = {
      spaceId,
      itemId: `${DESIGN_ITEM_PREFIX}${link.sessionId}`,
      contentType: 'artifact.design',
      revisionId: link.attemptId,
      locator: null,
    };
    await this.dependencies.authorize(validatedActor, target, 'editor');
    return this.dependencies.links.revokeShareLink(token);
  }

  private resolvePreviewTarget(request: StudioShareRequest): StudioContextTarget & {
    readonly sessionId: string;
    readonly revisionId: string;
  } {
    const { resource } = request;
    if (resource.kind !== 'preview') {
      throw new Error('Canvas Studio can share a published preview of one immutable revision at a time.');
    }

    const sessionId = resource.itemId.startsWith(DESIGN_ITEM_PREFIX)
      ? resource.itemId.slice(DESIGN_ITEM_PREFIX.length)
      : '';
    const session = sessionId ? this.dependencies.sessions.list().find((candidate) => candidate.sessionId === sessionId) : null;
    if (!sessionId || session?.metadata?.studioSpaceId !== resource.spaceId) {
      throw new Error('Studio preview share resource is not a valid Canvas Space item.');
    }
    if (resource.previewId !== `preview:${resource.revisionId}`) {
      throw new Error('Studio preview id must identify the requested immutable revision.');
    }

    return {
      sessionId,
      revisionId: resource.revisionId,
      spaceId: resource.spaceId,
      itemId: resource.itemId,
      contentType: 'artifact.design',
      locator: null,
    };
  }
}

function resolveTtl(expiresAt: string | undefined, now: Date): number {
  if (expiresAt === undefined) return DEFAULT_SHARE_TTL_MS;
  const ttlMs = Date.parse(expiresAt) - now.getTime();
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
    throw new Error('Studio share expiration must be a future date within the supported time range.');
  }

  return ttlMs;
}

function shareIdFromToken(token: string): string {
  if (!token.startsWith('zvsh_')) {
    throw new Error('Canvas share service returned an invalid share token.');
  }
  return `${SHARE_ID_PREFIX}${token.slice('zvsh_'.length)}`;
}

function tokenFromShareId(shareId: string): string {
  if (!shareId.startsWith(SHARE_ID_PREFIX)) {
    throw new Error('Invalid Studio share id.');
  }
  return `zvsh_${shareId.slice(SHARE_ID_PREFIX.length)}`;
}

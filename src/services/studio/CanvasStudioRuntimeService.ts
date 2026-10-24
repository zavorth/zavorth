import { randomBytes, randomUUID } from 'node:crypto';

import {
  StudioActorSchema,
  StudioContextTargetSchema,
  StudioProposalDecisionSchema,
  StudioProposalOperationSchema,
  StudioShareRequestSchema,
  type StudioActor,
  type StudioContextTarget,
} from '../../domain/studio/contracts/StudioContracts.js';
import { StudioProposalWorkflowService } from '../../domain/studio/application/StudioProposalWorkflowService.js';
import type { StudioProposalRepository } from '../../domain/studio/application/StudioProposalRepository.js';
import { StudioSurfaceRegistry } from '../../domain/studio/application/StudioSurfaceRegistry.js';
import { SqliteStudioProposalRepository } from '../../infrastructure/studio/SqliteStudioProposalRepository.js';
import { CanvasSessionService } from '../CanvasSessionService.js';
import { getDefaultCanvasShareLinkService, type CanvasShareLinkService } from '../design/CanvasShareLinkService.js';
import { getRuntimeEngineApiState } from '../RuntimeEngineApiStateService.js';
import { ArtifactTreeSchema } from '../../domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import { renderArtifactTree } from '../../domain/surface/application/renderers/index.js';
import { createCanvasStudioSurfaceModule, createStudioTarget } from './CanvasStudioSurfaceModule.js';
import { CanvasStudioShareService } from './CanvasStudioShareService.js';

const OWNER_METADATA_KEY = 'studioOwnerActorId';
const DESIGN_ITEM_PREFIX = 'design:';

export interface CanvasStudioRuntimeDependencies {
  readonly sessions: Pick<CanvasSessionService, 'list' | 'create' | 'addAttempt' | 'mergeSessionMetadata'>;
  readonly proposals?: StudioProposalRepository;
  readonly links?: Pick<CanvasShareLinkService, 'createShareLink' | 'getShareLink' | 'revokeShareLink'>;
}

export interface CanvasStudioListItem {
  readonly spaceId: string;
  readonly itemId: string;
  readonly contentType: 'artifact.design';
  readonly title: string;
  readonly revisionId: string;
  readonly updatedAt: string;
}

/** Authenticated application boundary for the first persistent Studio surface. */
export class CanvasStudioRuntimeService {
  private readonly registry = new StudioSurfaceRegistry();
  private readonly proposalWorkflow: StudioProposalWorkflowService;
  private readonly shareService: CanvasStudioShareService;
  private readonly proposals: StudioProposalRepository;
  private readonly agentProposalGrants = new Map<string, { actor: StudioActor; target: StudioContextTarget; expiresAt: number }>();

  private readonly sessions: CanvasStudioRuntimeDependencies['sessions'];

  public constructor(dependencies: CanvasStudioRuntimeDependencies) {
    this.sessions = dependencies.sessions;
    migrateLegacyStudioMetadata(this.sessions);
    const surface = createCanvasStudioSurfaceModule({ sessions: this.sessions });
    this.registry.register(surface);

    const authorize = async (actor: StudioActor, target: StudioContextTarget): Promise<void> => {
      assertOwnedSession(this.sessions, actor, target.itemId);
    };
    this.proposals = dependencies.proposals ?? new SqliteStudioProposalRepository();
    this.proposalWorkflow = new StudioProposalWorkflowService({
      registry: this.registry,
      proposals: this.proposals,
      authorize,
    });
    this.shareService = new CanvasStudioShareService({
      sessions: this.sessions,
      links: dependencies.links ?? getDefaultCanvasShareLinkService(),
      authorize,
    });
  }

  public async list(userId: string | null): Promise<readonly CanvasStudioListItem[]> {
    const actor = requireUserActor(userId);
    return this.sessions.list()
      .filter((session) => session.metadata?.[OWNER_METADATA_KEY] === actor.actorId)
      .map((session) => {
        const revisionId = getStudioActiveAttempt(session)?.id;
        if (!revisionId) return null;
        const attempt = session.attempts.find((candidate) => candidate.id === revisionId);
        if (!attempt) return null;
        return {
          spaceId: `space:${session.sessionId}`,
          itemId: `${DESIGN_ITEM_PREFIX}${session.sessionId}`,
          contentType: 'artifact.design' as const,
          title: attempt.summary || 'Untitled design',
          revisionId,
          updatedAt: session.updatedAt,
        };
      })
      .filter((item): item is CanvasStudioListItem => item !== null)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  public async create(userId: string | null, title: string): Promise<CanvasStudioListItem> {
    const actor = requireUserActor(userId);
    const normalizedTitle = title.trim();
    if (!normalizedTitle || normalizedTitle.length > 300) {
      throw new Error('Studio design title must contain between 1 and 300 characters.');
    }
    const session = await this.sessions.create({
      summary: normalizedTitle,
      sessionMetadata: { [OWNER_METADATA_KEY]: actor.actorId },
    });
    const tree = ArtifactTreeSchema.parse({
      artifactId: `studio-artifact:${randomUUID()}`,
      kind: 'artifact.design',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        palette: { tokens: { id: 'studio-default', name: 'Zavorth Studio' } },
        typography: {},
        layout: {},
      },
      nodes: [
        {
          nodeId: `studio-heading:${randomUUID()}`,
          type: 'heading',
          props: { level: 1 },
          content: normalizedTitle,
          evidence: { lastEditedBy: actor.actorId, rev: 1, timestamp: Date.now() },
        },
        {
          nodeId: `studio-paragraph:${randomUUID()}`,
          type: 'paragraph',
          props: {},
          content: 'Describe a change to ask Zavorth to prepare a reviewable proposal.',
          evidence: { lastEditedBy: actor.actorId, rev: 1, timestamp: Date.now() },
        },
      ],
      revision: { activeAttemptId: session.activeAttemptId ?? 'initial' },
    });
    const rendered = renderArtifactTree(tree);
    await this.sessions.addAttempt({
      sessionId: session.sessionId,
      summary: normalizedTitle,
      files: [
        { path: 'tree.json', mimeType: 'application/json', content: JSON.stringify(tree) },
        { path: 'index.html', mimeType: 'text/html', content: `${rendered.html}<style>${rendered.css}</style>` },
      ],
      logs: ['Studio design initialized from the canonical ArtifactTree.'],
      metadata: { artifactTree: tree },
    });
    const studioSession = this.sessions.list().find((candidate) => candidate.sessionId === session.sessionId);
    const studioAttempt = studioSession?.attempts.find((attempt) =>
      attempt.files.some((file) => file.path.replaceAll('\\', '/').endsWith('/tree.json') || file.path === 'tree.json'));
    if (!studioSession || !studioAttempt) {
      throw new Error('Studio design was created without a persisted ArtifactTree revision.');
    }
    this.sessions.mergeSessionMetadata(session.sessionId, { studioActiveAttemptId: studioAttempt.id });
    const item = await this.list(actor.actorId);
    const created = item.find((candidate) => candidate.itemId === `${DESIGN_ITEM_PREFIX}${session.sessionId}`);
    if (!created) throw new Error('Studio design was created but could not be loaded.');
    return created;
  }

  public async open(userId: string | null, input: { itemId: string; spaceId?: string; revisionId?: string }) {
    const actor = requireUserActor(userId);
    const session = this.requireOwnedSession(actor, input.itemId);
    const target = createStudioTarget({
      sessionId: session.sessionId,
      revisionId: input.revisionId ?? getStudioActiveAttempt(session)?.id ?? '',
    });
    if (input.spaceId && input.spaceId !== target.spaceId) {
      throw new Error('Studio item does not belong to the requested Space.');
    }
    return this.registry.requireCapability('artifact.design', 'open').module.open({
      scope: { kind: 'space', spaceId: target.spaceId },
      itemId: input.itemId,
      ...(input.revisionId ? { revisionId: input.revisionId } : {}),
    });
  }

  public async resolveContext(userId: string | null, rawTarget: unknown) {
    const actor = requireUserActor(userId);
    const target = StudioContextTargetSchema.parse(rawTarget);
    await this.authorize(actor, target);
    const surface = this.registry.requireCapability(target.contentType, 'agent-context').module;
    const context = await surface.resolveAgentContext?.(target);
    if (!context) throw new Error('The Studio surface cannot resolve agent context.');
    return context;
  }

  public async prepareAgentContext(userId: string | null, rawTarget: unknown) {
    const actor = requireUserActor(userId);
    const target = StudioContextTargetSchema.parse(rawTarget);
    await this.authorize(actor, target);
    const surface = this.registry.requireCapability(target.contentType, 'agent-context').module;
    const context = await surface.resolveAgentContext?.(target);
    if (!context) throw new Error('The Studio surface cannot resolve agent context.');
    this.pruneAgentProposalGrants();
    const proposalCapability = randomBytes(32).toString('hex');
    this.agentProposalGrants.set(proposalCapability, {
      actor,
      target,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    return { context, proposalCapability };
  }

  public async createAgentProposal(capability: string, summary: string, rawOperations: unknown[]) {
    this.pruneAgentProposalGrants();
    const grant = this.agentProposalGrants.get(capability);
    if (!grant) throw new Error('Studio proposal capability is missing, expired, or already used.');
    this.agentProposalGrants.delete(capability);
    return this.proposalWorkflow.create({
      target: grant.target,
      summary,
      operations: rawOperations.map((operation) => StudioProposalOperationSchema.parse(operation)),
      createdBy: { ...grant.actor, kind: 'agent' },
    });
  }

  public async listProposals(userId: string | null, itemId: string) {
    const actor = requireUserActor(userId);
    const session = this.requireOwnedSession(actor, itemId);
    const proposals = await this.proposals.listForItem(`${DESIGN_ITEM_PREFIX}${session.sessionId}`);
    return proposals.filter((proposal) => proposal.target.spaceId === `space:${session.sessionId}`);
  }

  public async createProposal(userId: string | null, input: { target: unknown; summary: string; operations: unknown[] }) {
    const actor = requireUserActor(userId);
    return this.proposalWorkflow.create({
      target: StudioContextTargetSchema.parse(input.target),
      summary: input.summary,
      operations: input.operations.map((operation) => StudioProposalOperationSchema.parse(operation)),
      createdBy: actor,
    });
  }

  public async reviewProposal(userId: string | null, proposalId: string) {
    return this.proposalWorkflow.review(proposalId, requireUserActor(userId));
  }

  public async decideProposal(userId: string | null, rawDecision: unknown) {
    const actor = requireUserActor(userId);
    const decision = StudioProposalDecisionSchema.parse({
      ...asRecord(rawDecision),
      decidedBy: actor,
    });
    return this.proposalWorkflow.decide(decision);
  }

  public async createShare(userId: string | null, rawRequest: unknown) {
    const actor = requireUserActor(userId);
    const request = StudioShareRequestSchema.parse({
      ...asRecord(rawRequest),
      createdBy: actor,
    });
    return this.shareService.create(request);
  }

  public async revokeShare(userId: string | null, shareId: string) {
    return this.shareService.revoke(shareId, requireUserActor(userId));
  }

  private async authorize(actor: StudioActor, target: StudioContextTarget): Promise<void> {
    assertOwnedSession(this.sessions, actor, target.itemId);
  }

  private requireOwnedSession(actor: StudioActor, itemId: string) {
    return assertOwnedSession(this.sessions, actor, itemId);
  }

  private pruneAgentProposalGrants(): void {
    const now = Date.now();
    for (const [capability, grant] of this.agentProposalGrants) {
      if (grant.expiresAt <= now) this.agentProposalGrants.delete(capability);
    }
    while (this.agentProposalGrants.size >= 1_000) {
      const oldestCapability = this.agentProposalGrants.keys().next().value;
      if (oldestCapability === undefined) return;
      this.agentProposalGrants.delete(oldestCapability);
    }
  }
}

let runtimeService: CanvasStudioRuntimeService | null = null;

export function getCanvasStudioRuntimeService(): CanvasStudioRuntimeService {
  if (!runtimeService) runtimeService = new CanvasStudioRuntimeService({ sessions: getRuntimeEngineApiState().canvasSessions });
  return runtimeService;
}

function requireUserActor(userId: string | null): StudioActor {
  const normalizedUserId = userId?.trim();
  if (!normalizedUserId) throw new Error('An authenticated user is required to use Studio.');
  return StudioActorSchema.parse({ kind: 'user', actorId: normalizedUserId });
}

function parseSessionId(itemId: string): string {
  if (!itemId.startsWith(DESIGN_ITEM_PREFIX)) throw new Error('Invalid Studio design item id.');
  return itemId.slice(DESIGN_ITEM_PREFIX.length);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Studio request must be an object.');
  }
  return value as Record<string, unknown>;
}

function assertOwnedSession(sessions: Pick<CanvasSessionService, 'list'>, actor: StudioActor, itemId: string) {
  const sessionId = parseSessionId(itemId);
  const session = sessions.list().find((candidate) => candidate.sessionId === sessionId);
  if (!session || session.metadata?.[OWNER_METADATA_KEY] !== actor.actorId) {
    throw new Error('Studio item was not found or is not accessible to this user.');
  }
  return session;
}

function migrateLegacyStudioMetadata(sessions: CanvasStudioRuntimeDependencies['sessions']): void {
  for (const session of sessions.list()) {
    const ownerActorId = findLegacyOwnerActorId(session);
    const studioAttempt = getStudioActiveAttempt(session);
    const metadata: Record<string, unknown> = {};
    if (!session.metadata?.[OWNER_METADATA_KEY] && ownerActorId) metadata[OWNER_METADATA_KEY] = ownerActorId;
    if (studioAttempt && session.metadata?.studioActiveAttemptId !== studioAttempt.id) {
      metadata.studioActiveAttemptId = studioAttempt.id;
    }
    if (Object.keys(metadata).length > 0) sessions.mergeSessionMetadata(session.sessionId, metadata);
  }
}

function findLegacyOwnerActorId(session: CanvasSessionSnapshot): string | null {
  const legacyAttempt = session.attempts.find((attempt) =>
    typeof attempt.metadata?.[OWNER_METADATA_KEY] === 'string');
  const actorId = legacyAttempt?.metadata?.[OWNER_METADATA_KEY];
  return typeof actorId === 'string' ? actorId : null;
}

function getStudioActiveAttempt(session: CanvasSessionSnapshot): CanvasAttemptSnapshot | null {
  const pinnedAttemptId = session.metadata?.studioActiveAttemptId;
  const pinnedAttempt = typeof pinnedAttemptId === 'string'
    ? session.attempts.find((attempt) => attempt.id === pinnedAttemptId)
    : undefined;
  if (pinnedAttempt && isStudioDesignAttempt(pinnedAttempt)) return pinnedAttempt;

  return session.attempts
    .filter(isStudioDesignAttempt)
    .sort((left, right) => right.round - left.round || right.createdAt.localeCompare(left.createdAt))[0] ?? null;
}

function isStudioDesignAttempt(attempt: CanvasAttemptSnapshot): boolean {
  return Boolean(
    attempt.metadata?.artifactTree ||
    attempt.metadata?.studioProposalId ||
    attempt.files.some((file) => file.path.replaceAll('\\', '/').endsWith('/tree.json') || file.path === 'tree.json'),
  );
}

import { randomUUID } from 'node:crypto';

import {
  StudioActorSchema,
  StudioContextTargetSchema,
  StudioProposalApplyRequestSchema,
  StudioProposalDecisionSchema,
  StudioProposalOperationSchema,
  StudioProposalReviewModelSchema,
  StudioProposalSchema,
  StudioSurfaceCurrentRevisionSchema,
  type StudioActor,
  type StudioContextTarget,
  type StudioProposal,
  type StudioProposalDecision,
  type StudioProposalOperation,
  type StudioProposalReviewModel,
  type StudioPermissionRole,
  type StudioSurfaceCurrentRevision,
} from '../contracts/StudioContracts.js';
import type { StudioProposalRepository } from './StudioProposalRepository.js';
import type { StudioSurfaceRegistry } from './StudioSurfaceRegistry.js';

export interface StudioProposalWorkflowDependencies {
  readonly registry: StudioSurfaceRegistry;
  readonly proposals: StudioProposalRepository;
  readonly authorize: (actor: StudioActor, target: StudioContextTarget, requiredRole: StudioPermissionRole) => Promise<void>;
  readonly createId?: () => string;
  readonly now?: () => Date;
}

export interface CreateStudioProposalInput {
  readonly target: StudioContextTarget;
  readonly summary: string;
  readonly operations: readonly StudioProposalOperation[];
  readonly createdBy: StudioActor;
}

export interface StudioProposalDecisionResult {
  readonly proposal: StudioProposal;
  readonly appliedRevision?: StudioSurfaceCurrentRevision;
  readonly followupProposal?: StudioProposal;
}

export class StudioProposalWorkflowError extends Error {
  public constructor(
    public readonly code: 'NOT_FOUND' | 'INVALID_STATE' | 'REVISION_CONFLICT' | 'OPERATION_NOT_FOUND' | 'CONCURRENT_DECISION',
    message: string,
  ) {
    super(message);
    this.name = 'StudioProposalWorkflowError';
  }
}

export class StudioProposalWorkflowService {
  private readonly createId: () => string;
  private readonly now: () => Date;

  public constructor(private readonly dependencies: StudioProposalWorkflowDependencies) {
    this.createId = dependencies.createId ?? (() => `studio-proposal:${randomUUID()}`);
    this.now = dependencies.now ?? (() => new Date());
  }

  public async create(input: CreateStudioProposalInput): Promise<StudioProposal> {
    const target = StudioContextTargetSchema.parse(input.target);
    const createdBy = StudioActorSchema.parse(input.createdBy);
    const operations = input.operations.map((operation) => StudioProposalOperationSchema.parse(operation));
    await this.dependencies.authorize(createdBy, target, 'editor');
    const surface = this.dependencies.registry.requireCapability(target.contentType, 'proposal');
    const context = await surface.module.resolveAgentContext?.(target);

    if (!context || context.target.revisionId !== target.revisionId) {
      throw new StudioProposalWorkflowError('REVISION_CONFLICT', 'The selected revision is no longer available.');
    }

    for (const operation of operations) {
      await surface.module.validateOperation?.(operation);
    }

    const timestamp = this.now().toISOString();
    const proposal = StudioProposalSchema.parse({
      id: this.createId(),
      target,
      baseRevisionId: target.revisionId,
      summary: input.summary,
      operations,
      status: 'ready',
      createdBy,
      createdAt: timestamp,
      updatedAt: timestamp,
    });

    await this.dependencies.proposals.create(proposal);
    return proposal;
  }

  public async review(proposalId: string, actor: StudioActor): Promise<StudioProposalReviewModel> {
    const proposal = await this.requireProposal(proposalId);
    await this.dependencies.authorize(actor, proposal.target, 'viewer');
    const module = this.dependencies.registry.requireCapability(proposal.target.contentType, 'proposal-review').module;
    const model = await module.createReviewModel?.(proposal);

    if (!model) {
      throw new StudioProposalWorkflowError('INVALID_STATE', 'This surface cannot render a proposal review.');
    }

    return StudioProposalReviewModelSchema.parse(model);
  }

  public async decide(rawDecision: StudioProposalDecision): Promise<StudioProposalDecisionResult> {
    const decision = StudioProposalDecisionSchema.parse(rawDecision);
    const proposal = await this.requireProposal(decision.proposalId);
    await this.dependencies.authorize(decision.decidedBy, proposal.target,
      decision.decision === 'reject' || decision.decision === 'request-changes' ? 'commenter' : 'editor');
    this.assertDecisionAllowed(proposal);

    if (proposal.status === 'applying' && (decision.decision === 'reject' || decision.decision === 'request-changes')) {
      throw new StudioProposalWorkflowError('INVALID_STATE', 'An in-progress proposal application can only be resumed or recovered.');
    }

    if (decision.decision === 'reject' || decision.decision === 'request-changes') {
      return { proposal: await this.saveDecision(proposal, decision) };
    }

    const requestedOperationIds = decision.decision === 'accept'
      ? proposal.operations.map((operation) => operation.id)
      : decision.operationIds;
    const isRecovery = proposal.status === 'applying';
    const operationIds = isRecovery ? (proposal.appliedOperationIds ?? []) : requestedOperationIds;
    if (isRecovery && !sameIds(operationIds, requestedOperationIds)) {
      throw new StudioProposalWorkflowError('INVALID_STATE', 'An in-progress proposal must be resumed with the same selected operations.');
    }
    const selectedOperations = this.selectOperations(proposal, operationIds);

    if (!isRecovery) {
      const currentRevision = await this.getCurrentRevision(proposal);
      if (currentRevision.revisionId !== decision.expectedRevisionId || currentRevision.revisionId !== proposal.baseRevisionId) {
        const staleProposal = StudioProposalSchema.parse({
          ...proposal,
          status: 'stale',
          updatedAt: this.nextUpdatedAt(proposal.updatedAt),
        });
        await this.saveOrThrow(proposal, staleProposal);
        throw new StudioProposalWorkflowError('REVISION_CONFLICT', 'The document changed after this proposal was prepared. Review it again before applying.');
      }
    }

    const applyingProposal = isRecovery
      ? proposal
      : StudioProposalSchema.parse({
        ...proposal,
        status: 'applying',
        appliedOperationIds: operationIds,
        updatedAt: this.nextUpdatedAt(proposal.updatedAt),
      });
    if (!isRecovery) await this.saveOrThrow(proposal, applyingProposal);

    const module = this.dependencies.registry.requireCapability(proposal.target.contentType, 'proposal-review').module;
    const applyRequest = StudioProposalApplyRequestSchema.parse({
      proposal: applyingProposal,
      operationIds,
      expectedRevisionId: decision.expectedRevisionId,
    });
    const appliedRevision = await module.applyProposal?.(applyRequest);

    if (!appliedRevision) {
      throw new StudioProposalWorkflowError('INVALID_STATE', 'This surface cannot apply reviewed proposals.');
    }

    return this.completeDecision(applyingProposal, selectedOperations, decision, appliedRevision);
  }

  private async completeDecision(
    applyingProposal: StudioProposal,
    selectedOperations: readonly StudioProposalOperation[],
    decision: Extract<StudioProposalDecision, { decision: 'accept' | 'accept-selected' }>,
    appliedRevision: StudioSurfaceCurrentRevision,
  ): Promise<StudioProposalDecisionResult> {
    const updatedAt = this.now().toISOString();
    const remainingOperations = applyingProposal.operations.filter((operation) =>
      !selectedOperations.some((selected) => selected.id === operation.id));
    const followupProposal = remainingOperations.length > 0
      ? StudioProposalSchema.parse({
        ...applyingProposal,
        id: this.createId(),
        target: { ...applyingProposal.target, revisionId: appliedRevision.revisionId },
        baseRevisionId: appliedRevision.revisionId,
        operations: remainingOperations,
        status: 'ready',
        createdAt: updatedAt,
        updatedAt,
        appliedOperationIds: [],
      })
      : undefined;
    const completedProposal = StudioProposalSchema.parse({
      ...applyingProposal,
      status: 'applied',
      updatedAt,
      appliedOperationIds: selectedOperations.map((operation) => operation.id),
      ...(followupProposal ? { followupProposalId: followupProposal.id } : {}),
    });

    await this.saveOrThrow(applyingProposal, completedProposal, followupProposal);

    return {
      proposal: completedProposal,
      appliedRevision,
      ...(followupProposal ? { followupProposal } : {}),
    };
  }

  private async saveDecision(proposal: StudioProposal, decision: StudioProposalDecision): Promise<StudioProposal> {
    const decidedProposal = StudioProposalSchema.parse({
      ...proposal,
      status: decision.decision === 'reject' ? 'rejected' : 'changes-requested',
      ...(decision.decision === 'request-changes' ? { reviewFeedback: decision.feedback } : {}),
      updatedAt: this.nextUpdatedAt(proposal.updatedAt),
    });
    await this.saveOrThrow(proposal, decidedProposal);
    return decidedProposal;
  }

  private async getCurrentRevision(proposal: StudioProposal): Promise<StudioSurfaceCurrentRevision> {
    const module = this.dependencies.registry.requireCapability(proposal.target.contentType, 'current-revision').module;
    const revision = await module.getCurrentRevision?.({
      spaceId: proposal.target.spaceId,
      itemId: proposal.target.itemId,
    });

    if (!revision) {
      throw new StudioProposalWorkflowError('INVALID_STATE', 'This surface cannot check the current revision.');
    }

    return StudioSurfaceCurrentRevisionSchema.parse(revision);
  }

  private async requireProposal(proposalId: string): Promise<StudioProposal> {
    const proposal = await this.dependencies.proposals.get(proposalId);

    if (!proposal) {
      throw new StudioProposalWorkflowError('NOT_FOUND', `Studio proposal "${proposalId}" was not found.`);
    }

    return proposal;
  }

  private assertDecisionAllowed(proposal: StudioProposal): void {
    if (proposal.status !== 'ready' && proposal.status !== 'changes-requested' && proposal.status !== 'applying') {
      throw new StudioProposalWorkflowError('INVALID_STATE', `Proposal cannot be reviewed while its status is "${proposal.status}".`);
    }
  }

  private selectOperations(proposal: StudioProposal, operationIds: readonly string[]): StudioProposalOperation[] {
    const operationMap = new Map(proposal.operations.map((operation) => [operation.id, operation]));
    const selectedOperations = operationIds.map((operationId) => operationMap.get(operationId));

    if (selectedOperations.some((operation) => operation === undefined)) {
      throw new StudioProposalWorkflowError('OPERATION_NOT_FOUND', 'The proposal contains an operation that was not found.');
    }

    return selectedOperations.filter((operation): operation is StudioProposalOperation => operation !== undefined);
  }

  private async saveOrThrow(
    previousProposal: StudioProposal,
    nextProposal: StudioProposal,
    followupProposal?: StudioProposal,
  ): Promise<void> {
    const saved = await this.dependencies.proposals.save(nextProposal, previousProposal.updatedAt, followupProposal);

    if (!saved) {
      throw new StudioProposalWorkflowError('CONCURRENT_DECISION', 'Another review changed this proposal. Refresh before continuing.');
    }
  }

  private nextUpdatedAt(previousUpdatedAt: string): string {
    const previousTime = Date.parse(previousUpdatedAt);
    const nextTime = Math.max(this.now().getTime(), previousTime + 1);
    return new Date(nextTime).toISOString();
  }
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

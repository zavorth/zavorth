import { StudioSurfaceRegistry } from '../../../src/domain/studio/application/StudioSurfaceRegistry.js';
import { StudioProposalWorkflowService } from '../../../src/domain/studio/application/StudioProposalWorkflowService.js';
import { type StudioProposal } from '../../../src/domain/studio/contracts/StudioContracts.js';
import { type StudioProposalRepository } from '../../../src/domain/studio/application/StudioProposalRepository.js';
import { type StudioSurfaceModulePort } from '../../../src/domain/studio/application/StudioSurfaceModulePort.js';

const actor = { kind: 'user' as const, actorId: 'user-1' };
const target = {
  spaceId: 'space-1',
  itemId: 'design-1',
  contentType: 'artifact.design',
  revisionId: 'revision-1',
  locator: { type: 'node', id: 'heading-1' },
};

function createOperation(id: string, content: string) {
  return {
    id,
    type: 'artifact.mutation',
    schemaVersion: 1,
    target: { type: 'node', id: 'heading-1' },
    payload: { content },
  };
}

function createSurfaceModule(): StudioSurfaceModulePort & {
  readonly currentRevisionId: string;
  readonly appliedOperationIds: string[];
  setCurrentRevisionId(revisionId: string): void;
} {
  const state = { currentRevisionId: 'revision-1', appliedOperationIds: [] as string[] };
  return {
    descriptor: {
      moduleId: 'artifact.design',
      displayNameKey: 'studio.designSurface',
      version: 1,
      contentTypes: ['artifact.design'],
      capabilities: ['open', 'current-revision', 'agent-context', 'proposal', 'proposal-review'],
    },
    async open() {
      return { itemId: target.itemId, revisionId: state.currentRevisionId, contentType: target.contentType, content: {} };
    },
    async getCurrentRevision() {
      return { itemId: target.itemId, revisionId: state.currentRevisionId, contentType: target.contentType };
    },
    async resolveAgentContext(requestTarget) {
      return { target: requestTarget, contentType: target.contentType, text: 'Selected heading', assetIds: [], contentDigest: 'digest-1' };
    },
    async validateOperation() {},
    async createReviewModel(proposal) {
      return { proposalId: proposal.id, contentType: target.contentType, presentationType: 'artifact-tree.diff', payload: { preview: true } };
    },
    async applyProposal(request) {
      state.appliedOperationIds.push(...request.operationIds);
      state.currentRevisionId = 'revision-2';
      return { itemId: target.itemId, revisionId: state.currentRevisionId, contentType: target.contentType };
    },
    get currentRevisionId() { return state.currentRevisionId; },
    setCurrentRevisionId(revisionId) { state.currentRevisionId = revisionId; },
    appliedOperationIds: state.appliedOperationIds,
  };
}

function createRepository(): StudioProposalRepository & { proposals: Map<string, StudioProposal> } {
  const proposals = new Map<string, StudioProposal>();
  return {
    proposals,
    async create(proposal) {
      if (proposals.has(proposal.id)) throw new Error('duplicate proposal');
      proposals.set(proposal.id, proposal);
    },
    async get(proposalId) {
      return proposals.get(proposalId) ?? null;
    },
    async listForItem(itemId) {
      return [...proposals.values()].filter((proposal) => proposal.target.itemId === itemId);
    },
    async save(proposal, expectedUpdatedAt, followupProposal) {
      const previous = proposals.get(proposal.id);
      if (!previous || previous.updatedAt !== expectedUpdatedAt) return false;
      proposals.set(proposal.id, proposal);
      if (followupProposal) proposals.set(followupProposal.id, followupProposal);
      return true;
    },
  };
}

function createWorkflow() {
  const module = createSurfaceModule();
  const registry = new StudioSurfaceRegistry();
  registry.register(module);
  const proposals = createRepository();
  const authorizationCalls: Array<{ actorId: string; itemId: string }> = [];
  let nextProposalId = 1;
  const workflow = new StudioProposalWorkflowService({
    registry,
    proposals,
    authorize: async (authorizedActor, authorizedTarget) => {
      authorizationCalls.push({ actorId: authorizedActor.actorId, itemId: authorizedTarget.itemId });
    },
    createId: () => `studio-proposal:${nextProposalId++}`,
    now: () => new Date('2026-10-23T10:00:00.000Z'),
  });
  return { workflow, module, proposals, authorizationCalls };
}

describe('StudioProposalWorkflowService', () => {
  it('creates a validated proposal from an authorized revision and builds its format review', async () => {
    const { workflow, proposals, authorizationCalls } = createWorkflow();
    const proposal = await workflow.create({
      target,
      summary: 'Improve the title.',
      operations: [createOperation('operation-1', 'A better title')],
      createdBy: actor,
    });

    expect(proposals.proposals.get(proposal.id)).toEqual(proposal);
    await expect(workflow.review(proposal.id, actor)).resolves.toMatchObject({
      proposalId: proposal.id,
      presentationType: 'artifact-tree.diff',
    });
    expect(authorizationCalls).toEqual([
      { actorId: actor.actorId, itemId: target.itemId },
      { actorId: actor.actorId, itemId: target.itemId },
    ]);
  });

  it('rejects a proposal when its selected revision is no longer resolvable', async () => {
    const { workflow, module } = createWorkflow();
    module.resolveAgentContext = async (requestTarget) => ({
      target: { ...requestTarget, revisionId: 'revision-2' },
      contentType: target.contentType,
      text: 'Newer content',
      assetIds: [],
      contentDigest: 'digest-2',
    });

    await expect(workflow.create({
      target,
      summary: 'Update title.',
      operations: [createOperation('operation-1', 'A better title')],
      createdBy: actor,
    })).rejects.toMatchObject({ code: 'REVISION_CONFLICT' });
  });

  it('marks proposals stale instead of applying them over a newer revision', async () => {
    const { workflow, module, proposals } = createWorkflow();
    const proposal = await workflow.create({
      target,
      summary: 'Update title.',
      operations: [createOperation('operation-1', 'A better title')],
      createdBy: actor,
    });
    module.setCurrentRevisionId('revision-2');

    await expect(workflow.decide({
      proposalId: proposal.id,
      decision: 'accept',
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    })).rejects.toMatchObject({ code: 'REVISION_CONFLICT' });
    expect(proposals.proposals.get(proposal.id)?.status).toBe('stale');
    expect(module.appliedOperationIds).toEqual([]);
  });

  it('persists request-changes feedback and limits follow-up review to the remaining operations', async () => {
    const { workflow, proposals, module } = createWorkflow();
    const proposal = await workflow.create({
      target,
      summary: 'Update the design.',
      operations: [
        createOperation('operation-1', 'A better title'),
        createOperation('operation-2', 'A better subtitle'),
      ],
      createdBy: actor,
    });

    const requested = await workflow.decide({
      proposalId: proposal.id,
      decision: 'request-changes',
      feedback: 'Keep the original title.',
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    });
    expect(requested.proposal.status).toBe('changes-requested');
    expect(requested.proposal.reviewFeedback).toBe('Keep the original title.');

    const resubmitted = await workflow.create({
      target,
      summary: 'Updated proposal.',
      operations: [createOperation('operation-2', 'A better subtitle')],
      createdBy: actor,
    });
    const partial = await workflow.decide({
      proposalId: resubmitted.id,
      decision: 'accept-selected',
      operationIds: ['operation-2'],
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    });

    expect(partial.proposal.status).toBe('applied');
    expect(partial.proposal.appliedOperationIds).toEqual(['operation-2']);
    expect(partial.followupProposal).toBeUndefined();
    expect(module.currentRevisionId).toBe('revision-2');
    expect(proposals.proposals.get(resubmitted.id)?.status).toBe('applied');
  });

  it('creates a new revision-bound follow-up when only part of a proposal is accepted', async () => {
    const { workflow, proposals } = createWorkflow();
    const proposal = await workflow.create({
      target,
      summary: 'Update the design.',
      operations: [
        createOperation('operation-1', 'A better title'),
        createOperation('operation-2', 'A better subtitle'),
      ],
      createdBy: actor,
    });

    const result = await workflow.decide({
      proposalId: proposal.id,
      decision: 'accept-selected',
      operationIds: ['operation-1'],
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    });

    expect(result.proposal.appliedOperationIds).toEqual(['operation-1']);
    expect(result.followupProposal).toMatchObject({
      baseRevisionId: 'revision-2',
      target: { revisionId: 'revision-2' },
      operations: [{ id: 'operation-2' }],
      status: 'ready',
    });
    expect(proposals.proposals.get(result.followupProposal!.id)).toEqual(result.followupProposal);
  });

  it('resumes the same idempotent application after a completion write fails', async () => {
    const { workflow, proposals, module } = createWorkflow();
    const proposal = await workflow.create({
      target,
      summary: 'Update title.',
      operations: [createOperation('operation-1', 'A better title')],
      createdBy: actor,
    });
    const save = proposals.save.bind(proposals);
    let failCompletionWrite = true;
    const applyProposal = module.applyProposal;
    let operationApplied = false;
    module.applyProposal = async (request) => {
      if (operationApplied) {
        return { itemId: target.itemId, revisionId: 'revision-2', contentType: target.contentType };
      }
      const result = await applyProposal!(request);
      operationApplied = true;
      return result;
    };
    proposals.save = async (nextProposal, expectedUpdatedAt, followupProposal) => {
      if (nextProposal.status === 'applied' && failCompletionWrite) {
        failCompletionWrite = false;
        return false;
      }
      return save(nextProposal, expectedUpdatedAt, followupProposal);
    };

    const decision = {
      proposalId: proposal.id,
      decision: 'accept' as const,
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    };
    await expect(workflow.decide(decision)).rejects.toMatchObject({ code: 'CONCURRENT_DECISION' });
    expect(proposals.proposals.get(proposal.id)).toMatchObject({
      status: 'applying',
      appliedOperationIds: ['operation-1'],
    });
    await expect(workflow.decide({
      proposalId: proposal.id,
      decision: 'reject',
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    })).rejects.toMatchObject({ code: 'INVALID_STATE' });

    const resumed = await workflow.decide(decision);
    expect(resumed.proposal.status).toBe('applied');
    expect(module.appliedOperationIds).toEqual(['operation-1']);
  });

  it('rejects a second decision after an optimistic concurrency conflict', async () => {
    const { workflow, proposals } = createWorkflow();
    const proposal = await workflow.create({
      target,
      summary: 'Update title.',
      operations: [createOperation('operation-1', 'A better title')],
      createdBy: actor,
    });
    proposals.proposals.set(proposal.id, { ...proposal, status: 'rejected', updatedAt: '2026-10-23T10:00:01.000Z' });

    await expect(workflow.decide({
      proposalId: proposal.id,
      decision: 'accept',
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    })).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});

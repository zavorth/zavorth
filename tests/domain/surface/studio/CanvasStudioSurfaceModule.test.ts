import type { CanvasAttemptCreateInput, CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasAttemptSnapshot, CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';
import {
  StudioProposalApplyRequestSchema,
  StudioProposalSchema,
} from '../../../../src/domain/studio/contracts/StudioContracts.js';
import {
  createCanvasStudioSurfaceModule,
  createStudioTarget,
} from '../../../../src/domain/surface/studio/CanvasStudioSurfaceModule.js';

const actor = { kind: 'user' as const, actorId: 'user-1' };
const sessionId = 'canvas-session-1';
const spaceId = 'space:studio-space-1';
const tree = {
  artifactId: 'design-1',
  kind: 'artifact.design' as const,
  schemaVersion: 'artifact-tree/v1' as const,
  aesthetic: {
    palette: { tokens: { id: 'tokens-1', name: 'Default' } },
    typography: {},
    layout: {},
  },
  nodes: [{
    nodeId: 'heading-1',
    type: 'heading' as const,
    props: { level: 1 },
    content: 'Original title',
    evidence: { lastEditedBy: 'user-1', rev: 1, timestamp: 1 },
  }],
  revision: { activeAttemptId: 'attempt-1' },
};

function createAttempt(id: string, revisionTree = tree): CanvasAttemptSnapshot {
  return {
    id,
    round: 1,
    status: 'ready',
    summary: 'Canvas design',
    sandboxWorkspace: null,
    files: [
      { path: 'tree.json', content: JSON.stringify(revisionTree), mimeType: 'application/json' },
      { path: 'index.html', content: '<h1>Original title</h1>', mimeType: 'text/html' },
    ],
    diffs: [],
    logs: [],
    previewUrl: null,
    metadata: { artifactTree: revisionTree },
    createdAt: '2026-10-23T10:00:00.000Z',
  };
}

function createSession(attempt = createAttempt('attempt-1')): CanvasSessionSnapshot {
  return {
    sessionId,
    metadata: { studioActiveAttemptId: attempt.id, studioSpaceId: spaceId },
    engineId: 'lite',
    designMode: 'draft',
    sandboxRunId: null,
    attempts: [attempt],
    activeAttemptId: attempt.id,
    files: attempt.files,
    diffs: [],
    logs: [],
    previewUrl: null,
    egressEvents: [],
    createdAt: '2026-10-23T10:00:00.000Z',
    updatedAt: '2026-10-23T10:00:00.000Z',
  };
}

function createSessionService(initialSession = createSession()) {
  const state = { session: initialSession };
  const service = {
    list: () => [state.session],
    async addAttempt(input: CanvasAttemptCreateInput) {
      const createdAttempt: CanvasAttemptSnapshot = {
        ...createAttempt(`attempt-${state.session.attempts.length + 1}`),
        round: state.session.attempts.length + 1,
        summary: input.summary ?? '',
        files: input.files ?? [],
        diffs: input.diffs ?? [],
        logs: input.logs ?? [],
        status: input.status ?? 'ready',
        metadata: input.metadata,
      };
      state.session.attempts.push(createdAttempt);
      state.session.activeAttemptId = createdAttempt.id;
      return state.session;
    },
    mergeSessionMetadata(sessionIdToUpdate: string, metadata: Record<string, unknown>) {
      if (sessionIdToUpdate !== state.session.sessionId) return null;
      state.session.metadata = { ...state.session.metadata, ...metadata };
      return state.session;
    },
  } satisfies Pick<CanvasSessionService, 'list' | 'addAttempt' | 'mergeSessionMetadata'>;

  return { service, state };
}

function createProposal(revisionId = 'attempt-1') {
  const target = createStudioTarget({
    sessionId,
    spaceId,
    revisionId,
    locator: { type: 'node', id: 'heading-1' },
  });
  return StudioProposalSchema.parse({
    id: 'studio-proposal:1',
    target,
    baseRevisionId: revisionId,
    summary: 'Replace the title.',
    operations: [{
      id: 'operation-1',
      type: 'artifact.mutation',
      schemaVersion: 1,
      target: { type: 'node', id: 'heading-1' },
      payload: {
        op: 'replace-node',
        target: { nodeId: 'heading-1' },
        payload: { content: 'Revised title' },
        correlation: { runId: 'studio-run-1', stepId: 'studio-step-1' },
      },
    }],
    status: 'ready',
    createdBy: actor,
    createdAt: '2026-10-23T10:00:00.000Z',
    updatedAt: '2026-10-23T10:00:00.000Z',
  });
}

describe('Canvas Studio surface module', () => {
  it('rejects legacy-scoped opens for persistent Studio designs', async () => {
    const { service } = createSessionService();
    const module = createCanvasStudioSurfaceModule({ sessions: service });

    await expect(module.open({
      scope: { kind: 'legacy', source: 'desktop.artifact-registry' },
      itemId: `design:${sessionId}`,
    })).rejects.toThrow('authoritative Space');
  });

  it('resolves stable targets and only includes the requested node context', async () => {
    const { service } = createSessionService();
    const module = createCanvasStudioSurfaceModule({ sessions: service });
    const target = createStudioTarget({
      sessionId,
      spaceId,
      revisionId: 'attempt-1',
      locator: { type: 'node', id: 'heading-1' },
    });

    await expect(module.resolveAgentContext?.(target)).resolves.toMatchObject({
      target,
      contentType: 'artifact.design',
      text: expect.stringContaining('Original title'),
      assetIds: [],
    });
  });

  it('renders a review preview without mutating the persisted revision', async () => {
    const { service, state } = createSessionService();
    const module = createCanvasStudioSurfaceModule({ sessions: service });

    const review = await module.createReviewModel?.(createProposal());

    expect(review).toMatchObject({
      presentationType: 'artifact-tree.diff',
      payload: {
        baseRevisionId: 'attempt-1',
        baseHtml: expect.stringContaining('Original title'),
        proposedHtml: expect.stringContaining('Revised title'),
      },
    });
    expect(state.session.activeAttemptId).toBe('attempt-1');
    expect(state.session.attempts).toHaveLength(1);
  });

  it('applies only the accepted operation to a new persistent Canvas attempt', async () => {
    const { service, state } = createSessionService();
    const module = createCanvasStudioSurfaceModule({ sessions: service });
    const proposal = createProposal();
    const request = StudioProposalApplyRequestSchema.parse({
      proposal,
      operationIds: ['operation-1'],
      expectedRevisionId: 'attempt-1',
    });

    await expect(module.applyProposal?.(request)).resolves.toMatchObject({
      itemId: `design:${sessionId}`,
      revisionId: 'attempt-2',
      contentType: 'artifact.design',
    });
    expect(state.session.activeAttemptId).toBe('attempt-2');
    expect(state.session.attempts[1]?.metadata).toMatchObject({
      studioProposalId: proposal.id,
      studioAppliedOperationIds: ['operation-1'],
      studioBaseRevisionId: 'attempt-1',
    });
    expect(state.session.attempts[1]?.files.find((file) => file.path === 'tree.json')?.content).toContain('Revised title');
  });

  it('rejects outdated proposals and safely handles an idempotent retry', async () => {
    const { service, state } = createSessionService();
    const module = createCanvasStudioSurfaceModule({ sessions: service });
    const proposal = createProposal();
    const request = StudioProposalApplyRequestSchema.parse({
      proposal,
      operationIds: ['operation-1'],
      expectedRevisionId: 'attempt-1',
    });

    const firstApplication = await module.applyProposal?.(request);
    await expect(module.applyProposal?.(request)).resolves.toEqual(firstApplication);
    expect(state.session.attempts).toHaveLength(2);

    const staleRequest = StudioProposalApplyRequestSchema.parse({
      ...request,
      proposal: { ...proposal, id: 'studio-proposal:2' },
    });
    await expect(module.applyProposal?.(staleRequest)).rejects.toThrow('Studio revision conflict');
  });

  it('rejects a proposal whose selected node no longer exists in the base revision', async () => {
    const session = createSession(createAttempt('attempt-1', { ...tree, nodes: [] }));
    const { service } = createSessionService(session);
    const module = createCanvasStudioSurfaceModule({ sessions: service });

    await expect(module.createReviewModel?.(createProposal())).rejects.toThrow('failed');
  });
});

import type { CanvasAttemptCreateInput, CanvasSessionCreateInput, CanvasSessionService } from '../../../src/services/CanvasSessionService.js';
import { CanvasSessionService as PersistentCanvasSessionService } from '../../../src/services/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../../src/services/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../src/services/GlassBoxTraceService.js';
import type { CanvasAttemptSnapshot, CanvasSessionSnapshot } from '../../../src/contracts/runtime/ExecutionEngineContract.js';
import type { StudioProposal, StudioProposalRepository } from '../../../src/domain/studio/application/StudioProposalRepository.js';
import type { CanvasShareLinkService } from '../../../src/services/design/CanvasShareLinkService.js';
import { CanvasStudioRuntimeService } from '../../../src/services/studio/CanvasStudioRuntimeService.js';

function makeAttempt(input: CanvasAttemptCreateInput, round: number): CanvasAttemptSnapshot {
  const now = new Date().toISOString();
  return {
    id: `attempt:${round}`,
    round,
    status: input.status ?? 'ready',
    summary: input.summary ?? 'Studio design',
    sandboxWorkspace: null,
    files: input.files ?? [],
    diffs: input.diffs ?? [],
    logs: input.logs ?? [],
    previewUrl: null,
    createdAt: now,
    metadata: input.metadata,
  };
}

function makeSession(input: CanvasSessionCreateInput): CanvasSessionSnapshot {
  const now = new Date().toISOString();
  const attempt = makeAttempt({
    summary: input.summary,
    files: input.files,
    metadata: input.metadata,
  }, 1);
  return {
    sessionId: input.sessionId ?? 'canvas:runtime-test',
    metadata: input.sessionMetadata,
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
  };
}

function createSessions() {
  const sessions: CanvasSessionSnapshot[] = [];
  const service = {
    list: () => sessions,
    create: async (input: CanvasSessionCreateInput = {}) => {
      const session = makeSession({ ...input, sessionId: input.sessionId ?? 'canvas:runtime-test' });
      sessions.push(session);
      return session;
    },
    addAttempt: async (input: CanvasAttemptCreateInput) => {
      const session = sessions.find((candidate) => candidate.sessionId === input.sessionId);
      if (!session) return null;
      const attempt = makeAttempt(input, session.attempts.length + 1);
      session.attempts.push(attempt);
      session.activeAttemptId = attempt.id;
      session.files = attempt.files;
      session.updatedAt = new Date().toISOString();
      return session;
    },
    mergeSessionMetadata: (sessionId: string, metadata: Record<string, unknown>) => {
      const session = sessions.find((candidate) => candidate.sessionId === sessionId);
      if (!session) return null;
      session.metadata = { ...session.metadata, ...metadata };
      return session;
    },
  } satisfies Pick<CanvasSessionService, 'list' | 'create' | 'addAttempt' | 'mergeSessionMetadata'>;
  return service;
}

function createPersistentSessions(): PersistentCanvasSessionService {
  const previewServer = {
    registerSession: async (session: { sessionId: string }) => `http://127.0.0.1/canvas/${session.sessionId}`,
    getAttemptUrl: (_sessionId: string, attemptId: string) => `http://127.0.0.1/attempt/${attemptId}`,
  };
  const trace = { append: () => undefined };
  return new PersistentCanvasSessionService(
    previewServer as unknown as CanvasPreviewServer,
    trace as unknown as GlassBoxTraceService,
    { enablePersistence: false },
  );
}

function createProposalRepository(): StudioProposalRepository {
  const records = new Map<string, StudioProposal>();
  return {
    async create(proposal) { records.set(proposal.id, proposal); },
    async get(proposalId) { return records.get(proposalId) ?? null; },
    async listForItem(itemId) { return [...records.values()].filter((proposal) => proposal.target.itemId === itemId); },
    async save(proposal, expectedUpdatedAt, followupProposal) {
      if (records.get(proposal.id)?.updatedAt !== expectedUpdatedAt) return false;
      records.set(proposal.id, proposal);
      if (followupProposal) records.set(followupProposal.id, followupProposal);
      return true;
    },
  };
}

describe('CanvasStudioRuntimeService', () => {
  it('creates durable design revisions, scopes discovery to the authenticated owner, and resolves exact item context', async () => {
    const sessions = createSessions();
    const runtime = new CanvasStudioRuntimeService({
      sessions,
      proposals: createProposalRepository(),
      links: {
        async createShareLink() { throw new Error('Unused in this test.'); },
        getShareLink() { return null; },
        revokeShareLink() { return false; },
      } as Pick<CanvasShareLinkService, 'createShareLink' | 'getShareLink' | 'revokeShareLink'>,
    });

    const design = await runtime.create('user-1', 'Project brief');
    expect(design).toMatchObject({
      spaceId: 'space:canvas:runtime-test',
      itemId: 'design:canvas:runtime-test',
      contentType: 'artifact.design',
      title: 'Project brief',
      revisionId: 'attempt:2',
    });
    const owningSession = sessions.list()[0]!;
    owningSession.attempts.unshift({
      id: 'artifact:visual',
      round: owningSession.attempts.length + 1,
      status: 'ready',
      summary: 'Visual artifact: chart (chart)',
      sandboxWorkspace: null,
      files: [{ path: 'artifacts/chart.canvas.json', mimeType: 'application/json', content: '{}'}],
      diffs: [],
      logs: [],
      previewUrl: null,
      createdAt: new Date().toISOString(),
      metadata: { visualArtifact: true, kind: 'chart', title: 'chart' },
    });
    owningSession.activeAttemptId = 'artifact:visual';
    await expect(runtime.list('user-1')).resolves.toMatchObject([{ revisionId: design.revisionId }]);
    await expect(runtime.open('user-1', { itemId: design.itemId })).resolves.toMatchObject({ revisionId: design.revisionId });
    await expect(runtime.list('user-2')).resolves.toEqual([]);
    await expect(runtime.open('user-2', { itemId: design.itemId })).rejects.toThrow('not accessible');

    const opened = await runtime.open('user-1', design);
    expect(opened.revisionId).toBe(design.revisionId);
    const context = await runtime.resolveContext('user-1', {
      spaceId: design.spaceId,
      itemId: design.itemId,
      contentType: design.contentType,
      revisionId: design.revisionId,
      locator: null,
    });
    expect(context.text).toContain('Project brief');
    expect(context.contentDigest).toMatch(/^[a-f0-9]{64}$/);
  });

  it('lets an agent capability create a persisted proposal that the owner can review and accept', async () => {
    const sessions = createSessions();
    const proposals = createProposalRepository();
    const runtime = new CanvasStudioRuntimeService({
      sessions,
      proposals,
      links: {
        async createShareLink() { throw new Error('Unused in this test.'); },
        getShareLink() { return null; },
        revokeShareLink() { return false; },
      } as Pick<CanvasShareLinkService, 'createShareLink' | 'getShareLink' | 'revokeShareLink'>,
    });
    const design = await runtime.create('user-1', 'Project brief');
    const initialAttempt = sessions.list()[0]?.attempts[1];
    const tree = initialAttempt?.metadata?.artifactTree as { nodes: Array<{ nodeId: string }> };
    const nodeId = tree.nodes[0]?.nodeId;
    expect(nodeId).toBeDefined();
    const prepared = await runtime.prepareAgentContext('user-1', {
      spaceId: design.spaceId,
      itemId: design.itemId,
      contentType: design.contentType,
      revisionId: design.revisionId,
      locator: { type: 'node', id: nodeId },
    });
    const proposal = await runtime.createAgentProposal(prepared.proposalCapability, 'Rename the heading', [{
      id: 'operation:rename-heading',
      type: 'artifact.mutation',
      schemaVersion: 1,
      target: { type: 'node', id: nodeId },
      payload: {
        op: 'replace-node',
        target: { nodeId },
        payload: { content: 'Updated heading' },
        correlation: { runId: 'agent-run:one', stepId: 'step:one' },
      },
    }]);

    await expect(runtime.createAgentProposal(prepared.proposalCapability, 'Replay', [])).rejects.toThrow('expired, or already used');
    const review = await runtime.reviewProposal('user-1', proposal.id);
    expect(JSON.stringify(review.payload)).toContain('Updated heading');
    const decision = await runtime.decideProposal('user-1', {
      proposalId: proposal.id,
      decision: 'accept',
      expectedRevisionId: design.revisionId,
    });
    expect(decision.proposal.status).toBe('applied');
    expect(decision.appliedRevision?.revisionId).toBe('attempt:3');
    await expect(runtime.listProposals('user-1', design.itemId)).resolves.toMatchObject([
      { id: proposal.id, status: 'applied' },
    ]);
  });

  it('keeps a Studio design owned and open after the real Canvas service prepends a visual artifact', async () => {
    const sessions = createPersistentSessions();
    const runtime = new CanvasStudioRuntimeService({
      sessions,
      proposals: createProposalRepository(),
      links: {
        async createShareLink() { throw new Error('Unused in this test.'); },
        getShareLink() { return null; },
        revokeShareLink() { return false; },
      } as Pick<CanvasShareLinkService, 'createShareLink' | 'getShareLink' | 'revokeShareLink'>,
    });

    const design = await runtime.create('user-1', 'Studio ownership regression');
    const sessionId = design.itemId.slice('design:'.length);
    const artifact = sessions.recordVisualArtifact(sessionId, {
      title: 'Agent chart',
      kind: 'chart',
      document: { type: 'bar', values: [1, 2] },
    });
    if (!artifact) throw new Error('Canvas did not persist the visual artifact.');
    await expect(runtime.list('user-1')).resolves.toMatchObject([{ itemId: design.itemId, revisionId: design.revisionId }]);
    await expect(runtime.open('user-1', { itemId: design.itemId })).resolves.toMatchObject({ revisionId: design.revisionId });
    await expect(runtime.open('user-1', { itemId: design.itemId, revisionId: artifact.attemptId })).rejects.toThrow('was not found');
    await expect(runtime.list('user-2')).resolves.toEqual([]);
  });

  it('requires a server-authenticated user before creating a design', async () => {
    const runtime = new CanvasStudioRuntimeService({
      sessions: createSessions(),
      proposals: createProposalRepository(),
      links: {
        async createShareLink() { throw new Error('Unused in this test.'); },
        getShareLink() { return null; },
        revokeShareLink() { return false; },
      } as Pick<CanvasShareLinkService, 'createShareLink' | 'getShareLink' | 'revokeShareLink'>,
    });

    await expect(runtime.create(null, 'Private')).rejects.toThrow('authenticated user');
  });
});

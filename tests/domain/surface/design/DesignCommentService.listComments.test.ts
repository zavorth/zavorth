import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesignCommentService } from '../../../../src/domain/surface/design/DesignCommentService.js';
import { DesignSelectionBridge } from '../../../../src/domain/surface/design/DesignSelectionBridge.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';
import { type DesignSelection } from '../../../../src/domain/ecosystem/application/contracts/DesignSelectionContract.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/**
 * Builds a REAL CanvasSessionService (canonical persistSession path) against
 * a temp storage dir; only the preview/trace collaborators are stubbed, as
 * in the sibling DesignCommentService suite.
 */
function createSessionService(tempDir: string): CanvasSessionService {
  const previewServer = {
    registerSession: jest.fn(async (session: { sessionId: string }) => `http://127.0.0.1:4040/canvas/${session.sessionId}`),
    getAttemptUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
    getDiagnostics: jest.fn(() => ({
      running: true,
      baseUrl: 'http://127.0.0.1:4040',
      sessionCount: 1,
      ttlMs: 1800000,
      maxSessions: 10,
    })),
  };

  const traceService = {
    append: jest.fn(),
  };

  return new CanvasSessionService(
    asPartial<CanvasPreviewServer>(previewServer),
    asPartial<GlassBoxTraceService>(traceService),
    { storageDir: tempDir, enablePersistence: true },
  );
}

function registerGeometrySelection(
  bridge: DesignSelectionBridge,
  id: string,
  attemptId: string,
): void {
  const selection: DesignSelection = {
    id,
    attemptId,
    round: 1,
    anchor: 'geometry',
    selector: 'geometry(50%,50%)',
    stableId: null,
    textQuote: null,
    rect: { x: 50, y: 50, width: 24, height: 24 },
    tagName: 'pin',
    computedStyles: {},
    capturedAt: new Date().toISOString(),
  };
  bridge.registerSelection(selection);
}

describe('DesignCommentService.listComments (sessionId filter via the canonical attempt relation)', () => {
  let tempDir: string;
  let selectionBridge: DesignSelectionBridge;
  let sessionService: CanvasSessionService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-list-comments-'));
    selectionBridge = new DesignSelectionBridge();
    sessionService = createSessionService(tempDir);
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns only the comments whose attempts belong to the requested session', async () => {
    const commentService = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    const sessionA = await sessionService.create({ sessionId: 'canvas:list-session-a' });
    const sessionB = await sessionService.create({ sessionId: 'canvas:list-session-b' });
    const attemptA1 = sessionA.attempts[0]!;

    const updatedA: CanvasSessionSnapshot = (await sessionService.addAttempt({
      sessionId: sessionA.sessionId,
      files: [{ path: 'index.html', content: '<p>round 2</p>', mimeType: 'text/html' }],
    }))!;
    const attemptA2 = updatedA.attempts[updatedA.attempts.length - 1]!;
    const attemptB1 = sessionB.attempts[0]!;

    registerGeometrySelection(selectionBridge, 'sel_a1', attemptA1.id);
    registerGeometrySelection(selectionBridge, 'sel_a2', attemptA2.id);
    registerGeometrySelection(selectionBridge, 'sel_b1', attemptB1.id);

    const commentA1 = await commentService.createComment({
      sessionId: sessionA.sessionId,
      selectionId: 'sel_a1',
      body: 'Comment bound to session A attempt 1',
      attemptId: attemptA1.id,
    });
    const commentA2 = await commentService.createComment({
      sessionId: sessionA.sessionId,
      selectionId: 'sel_a2',
      body: 'Comment bound to session A attempt 2',
      attemptId: attemptA2.id,
    });
    const commentB1 = await commentService.createComment({
      sessionId: sessionB.sessionId,
      selectionId: 'sel_b1',
      body: 'Comment bound to session B attempt 1',
      attemptId: attemptB1.id,
    });

    const scopedToA = commentService.listComments({ sessionId: sessionA.sessionId });
    expect(scopedToA).toHaveLength(2);
    const scopedIds = scopedToA.map((comment) => comment.id);
    expect(scopedIds).toContain(commentA1.id);
    expect(scopedIds).toContain(commentA2.id);
    expect(scopedIds).not.toContain(commentB1.id);

    const scopedToB = commentService.listComments({ sessionId: sessionB.sessionId });
    expect(scopedToB).toHaveLength(1);
    expect(scopedToB[0]?.id).toBe(commentB1.id);
  });

  it('combines the sessionId filter with the attemptId and status filters', async () => {
    const commentService = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    const sessionA = await sessionService.create({ sessionId: 'canvas:combo-session-a' });
    const sessionB = await sessionService.create({ sessionId: 'canvas:combo-session-b' });
    const attemptA1 = sessionA.attempts[0]!;
    const attemptB1 = sessionB.attempts[0]!;

    registerGeometrySelection(selectionBridge, 'sel_combo_a1', attemptA1.id);
    registerGeometrySelection(selectionBridge, 'sel_combo_b1', attemptB1.id);

    await commentService.createComment({
      sessionId: sessionA.sessionId,
      selectionId: 'sel_combo_a1',
      body: 'Session A comment',
      attemptId: attemptA1.id,
    });
    await commentService.createComment({
      sessionId: sessionB.sessionId,
      selectionId: 'sel_combo_b1',
      body: 'Session B comment',
      attemptId: attemptB1.id,
    });

    const bothSessions = commentService.listComments();
    expect(bothSessions).toHaveLength(2);

    const sessionAOpen = commentService.listComments({
      sessionId: sessionA.sessionId,
      status: 'open',
    });
    expect(sessionAOpen).toHaveLength(1);
    expect(sessionAOpen[0]?.attemptId).toBe(attemptA1.id);

    const crossAttempt = commentService.listComments({
      sessionId: sessionA.sessionId,
      attemptId: attemptB1.id,
    });
    expect(crossAttempt).toHaveLength(0);
  });

  it('returns an empty list for an unknown sessionId', async () => {
    const commentService = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    const session = await sessionService.create({ sessionId: 'canvas:known-session' });
    const attempt = session.attempts[0]!;
    registerGeometrySelection(selectionBridge, 'sel_known', attempt.id);
    await commentService.createComment({
      sessionId: session.sessionId,
      selectionId: 'sel_known',
      body: 'Known session comment',
      attemptId: attempt.id,
    });

    expect(commentService.listComments({ sessionId: 'canvas:never-created' })).toEqual([]);
    expect(commentService.listComments({ sessionId: session.sessionId })).toHaveLength(1);
  });

  it('degrades to no matches when the sessionService cannot list sessions', async () => {
    const degradedService = asPartial<CanvasSessionService>({});
    const commentService = new DesignCommentService({
      sessionService: degradedService,
      selectionBridge,
      storageDir: tempDir,
    });

    registerGeometrySelection(selectionBridge, 'sel_degraded', 'attempt:degraded');
    const comment = await commentService.createComment({
      sessionId: 'canvas:degraded',
      selectionId: 'sel_degraded',
      body: 'Comment on a degraded service',
      attemptId: 'attempt:degraded',
    });

    expect(comment.id).toMatch(/^cmt_/);
    expect(commentService.listComments({ sessionId: 'canvas:degraded' })).toEqual([]);
    expect(commentService.listComments()).toHaveLength(1);
  });
});

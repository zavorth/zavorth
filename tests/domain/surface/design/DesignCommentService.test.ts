import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesignCommentService } from '../../../../src/domain/surface/design/DesignCommentService.js';
import { DesignSelectionBridge } from '../../../../src/domain/surface/design/DesignSelectionBridge.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';
import type { ILlmProvider, ChatMessage, LlmResponse } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createMockSessionService(tempDir: string) {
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

  const sessionService = new CanvasSessionService(
    asPartial<CanvasPreviewServer>(previewServer),
    asPartial<GlassBoxTraceService>(traceService),
    { storageDir: tempDir, enablePersistence: true },
  );

  return { sessionService, previewServer, traceService };
}

describe('DesignCommentService (Wave 3 - G11 Comment & Scoped Refinement)', () => {
  let tempDir: string;
  let selectionBridge: DesignSelectionBridge;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-design-comment-'));
    selectionBridge = new DesignSelectionBridge();
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates open comments anchored to registered element selections', async () => {
    const { sessionService } = createMockSessionService(tempDir);
    const commentService = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    const selection = selectionBridge.parseSelectionPayload({
      id: 'sel_nav',
      attemptId: 'att_1',
      round: 1,
      anchor: 'stable-id',
      selector: '[data-zv-id="main-nav"]',
      stableId: 'main-nav',
      tagName: 'header',
      rect: { x: 0, y: 0, width: 800, height: 60 },
    });

    const comment = await commentService.createComment({
      sessionId: 'canvas:test-1',
      selectionId: selection.id,
      body: 'Make the navbar background slightly translucent with backdrop blur',
      author: 'lead-designer',
    });

    expect(comment.id).toMatch(/^cmt_/);
    expect(comment.status).toBe('open');
    expect(comment.selectionId).toBe('sel_nav');
    expect(comment.author).toBe('lead-designer');
    expect(comment.resolvedAt).toBeNull();
    expect(comment.resultingAttemptId).toBeNull();

    const retrieved = commentService.getComment(comment.id);
    expect(retrieved).toEqual(comment);

    const list = commentService.listComments({ status: 'open' });
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(comment.id);
  });

  it('rejects empty comment bodies or missing selections with clear errors', async () => {
    const { sessionService } = createMockSessionService(tempDir);
    const commentService = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    await expect(
      commentService.createComment({
        sessionId: 'canvas:test-1',
        selectionId: 'nonexistent-sel',
        body: 'Valid body',
      }),
    ).rejects.toThrow('DesignSelection with ID "nonexistent-sel" was not found.');

    selectionBridge.parseSelectionPayload({ id: 'sel_valid', tagName: 'button' });

    await expect(
      commentService.createComment({
        sessionId: 'canvas:test-1',
        selectionId: 'sel_valid',
        body: '   ',
      }),
    ).rejects.toThrow('Comment body must be a non-empty string.');
  });

  it('dismisses comments cleanly with timestamp', async () => {
    const { sessionService } = createMockSessionService(tempDir);
    const commentService = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    selectionBridge.parseSelectionPayload({ id: 'sel_btn', tagName: 'button' });
    const comment = await commentService.createComment({
      sessionId: 'canvas:test-1',
      selectionId: 'sel_btn',
      body: 'Deprecate button',
    });

    const dismissed = await commentService.dismissComment(comment.id);
    expect(dismissed?.status).toBe('dismissed');
    expect(dismissed?.resolvedAt).toBeTruthy();

    const openList = commentService.listComments({ status: 'open' });
    expect(openList).toHaveLength(0);

    const dismissedList = commentService.listComments({ status: 'dismissed' });
    expect(dismissedList).toHaveLength(1);
  });

  it('persists comments to disk durably and reloads across restarts', async () => {
    const { sessionService } = createMockSessionService(tempDir);
    const commentService1 = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    selectionBridge.parseSelectionPayload({ id: 'sel_1', tagName: 'div' });
    const c1 = await commentService1.createComment({
      sessionId: 'canvas:test-1',
      selectionId: 'sel_1',
      body: 'Durable comment 1',
    });

    const commentsFile = path.join(tempDir, 'comments.json');
    expect(fs.existsSync(commentsFile)).toBe(true);

    const commentService2 = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    const reloaded = commentService2.getComment(c1.id);
    expect(reloaded).not.toBeNull();
    expect(reloaded?.body).toBe('Durable comment 1');
  });

  it('applies scoped refinement producing round N+1 attempt with preserved stable anchors via LLM', async () => {
    const { sessionService } = createMockSessionService(tempDir);

    const initialHtml = `<!doctype html>
<html>
<head><title>App</title></head>
<body>
  <header data-zv-id="header-nav" class="p-4 bg-black"><h1>Header</h1></header>
  <main>
    <button data-zv-id="cta-button" class="bg-gray-800 text-white px-4 py-2">Click Me</button>
  </main>
</body>
</html>`;

    const initialSession = await sessionService.create({
      summary: 'Initial screen',
      files: [{ path: 'index.html', content: initialHtml, mimeType: 'text/html' }],
    });

    const selection = selectionBridge.parseSelectionPayload({
      id: 'sel_cta',
      attemptId: initialSession.activeAttemptId!,
      round: 1,
      anchor: 'stable-id',
      selector: '[data-zv-id="cta-button"]',
      stableId: 'cta-button',
      tagName: 'button',
      rect: { x: 50, y: 100, width: 120, height: 40 },
    });

    const mockLlm: ILlmProvider = {
      name: 'mock-llm',
      chat: jest.fn(async (messages: ChatMessage[]): Promise<LlmResponse> => {
        expect(messages[0]?.role).toBe('system');
        expect(messages[1]?.content).toContain('cta-button');
        return {
          content: '<button data-zv-id="cta-button" class="bg-emerald-500 hover:bg-emerald-600 text-black font-bold px-6 py-3 rounded-xl shadow-lg transition">Get Started Now</button>',
          toolCalls: [],
          finishReason: 'stop',
          tokens: { input: 150, output: 80 },
        };
      }),
    };

    const commentService = new DesignCommentService({
      sessionService,
      selectionBridge,
      llmProvider: mockLlm,
      storageDir: tempDir,
    });

    const comment = await commentService.createComment({
      sessionId: initialSession.sessionId,
      selectionId: selection.id,
      body: 'Change CTA to bright emerald with larger padding and label "Get Started Now"',
    });

    const refinementResult = await commentService.applyCommentRefinement({
      sessionId: initialSession.sessionId,
      commentId: comment.id,
    });

    expect(refinementResult.round).toBe(2);
    expect(refinementResult.targetElement).toContain('cta-button');
    expect(refinementResult.comment.status).toBe('applied');
    expect(refinementResult.comment.resolvedAt).toBeTruthy();
    expect(refinementResult.comment.resultingAttemptId).toBe(refinementResult.newAttemptId);

    const session = await sessionService.getOrCreate(initialSession.sessionId);
    expect(session.attempts).toHaveLength(2);
    expect(session.attempts[1]?.round).toBe(2);
    expect(session.attempts[1]?.files[0]?.content).toContain('bg-emerald-500');
    expect(session.attempts[1]?.files[0]?.content).toContain('Get Started Now');
    expect(session.attempts[1]?.files[0]?.content).toContain('data-zv-id="cta-button"');
    expect(session.attempts[1]?.files[0]?.content).toContain('<header data-zv-id="header-nav"');
  });

  it('performs deterministic scoped refinement fallback when no LLM is provided', async () => {
    const { sessionService } = createMockSessionService(tempDir);

    const initialHtml = `<!doctype html>
<html>
<body>
  <div data-zv-id="metric-card" class="p-6 bg-slate-900 rounded-lg">
    <span data-zv-id="metric-val">42</span>
  </div>
</body>
</html>`;

    const initialSession = await sessionService.create({
      summary: 'Dashboard card',
      files: [{ path: 'index.html', content: initialHtml, mimeType: 'text/html' }],
    });

    const selection = selectionBridge.parseSelectionPayload({
      id: 'sel_metric',
      attemptId: initialSession.activeAttemptId!,
      round: 1,
      anchor: 'stable-id',
      selector: '[data-zv-id="metric-card"]',
      stableId: 'metric-card',
      tagName: 'div',
      rect: { x: 10, y: 10, width: 300, height: 150 },
    });

    const commentService = new DesignCommentService({
      sessionService,
      selectionBridge,
      storageDir: tempDir,
    });

    const comment = await commentService.createComment({
      sessionId: initialSession.sessionId,
      selectionId: selection.id,
      body: 'Make the card background emerald and rounded-full',
    });

    const result = await commentService.applyCommentRefinement({
      sessionId: initialSession.sessionId,
      commentId: comment.id,
    });

    expect(result.round).toBe(2);
    const updatedHtml = (await sessionService.getOrCreate(initialSession.sessionId)).attempts[1]?.files[0]?.content;
    expect(updatedHtml).toContain('bg-emerald-500');
    expect(updatedHtml).toContain('rounded-full');
    expect(updatedHtml).toContain('data-zv-id="metric-card"');
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesignCommentTool } from '../../../../src/domain/ecosystem/tools/DesignCommentTool.js';
import { DesignCommentService } from '../../../../src/domain/surface/design/DesignCommentService.js';
import { DesignSelectionBridge } from '../../../../src/domain/surface/design/DesignSelectionBridge.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createTestHarness(tempDir: string) {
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

  const selectionBridge = new DesignSelectionBridge();
  const commentService = new DesignCommentService({
    sessionService,
    selectionBridge,
    storageDir: tempDir,
  });

  const tool = new DesignCommentTool({
    commentService,
    selectionBridge,
  });

  return { sessionService, selectionBridge, commentService, tool };
}

describe('DesignCommentTool (Wave 3 - zavorth_design_comment)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-tool-comment-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('exposes accurate tool metadata and parameters schema', () => {
    const { tool } = createTestHarness(tempDir);
    expect(tool.name).toBe('zavorth_design_comment');
    expect(tool.description).toContain('Manages visual element comments');
    expect(tool.parameters.properties.action.enum).toEqual(['comment', 'refine', 'list', 'dismiss']);
    expect(tool.parameters.required).toEqual(['action', 'session_id']);
  });

  it('creates an element-anchored comment via action "comment"', async () => {
    const { tool, selectionBridge } = createTestHarness(tempDir);

    const selection = selectionBridge.parseSelectionPayload({
      id: 'sel_header',
      attemptId: 'att_1',
      round: 1,
      anchor: 'stable-id',
      selector: '[data-zv-id="header-bar"]',
      stableId: 'header-bar',
      tagName: 'header',
      rect: { x: 0, y: 0, width: 800, height: 70 },
    });

    const output = await tool.execute({
      action: 'comment',
      session_id: 'canvas:session-42',
      selection_id: selection.id,
      body: 'Make header sticky with backdrop filter',
      author: 'lead-dev',
    });

    expect(output).toContain('### Zavorth Studio — Comment Anchored');
    expect(output).toContain('`canvas:session-42`');
    expect(output).toContain('`header-bar`');
    expect(output).toContain('Make header sticky with backdrop filter');
    expect(output).toContain('`open`');
  });

  it('executes scoped refinement via action "refine" and increments round', async () => {
    const { tool, selectionBridge, sessionService } = createTestHarness(tempDir);

    const initialSession = await sessionService.create({
      summary: 'Initial landing page',
      files: [
        {
          path: 'index.html',
          content: '<!doctype html><html><body><button data-zv-id="cta-btn" class="bg-blue-500">Submit</button></body></html>',
          mimeType: 'text/html',
        },
      ],
    });

    const selection = selectionBridge.parseSelectionPayload({
      id: 'sel_cta_btn',
      attemptId: initialSession.activeAttemptId!,
      round: 1,
      anchor: 'stable-id',
      selector: '[data-zv-id="cta-btn"]',
      stableId: 'cta-btn',
      tagName: 'button',
      rect: { x: 10, y: 10, width: 100, height: 40 },
    });

    const output = await tool.execute({
      action: 'refine',
      session_id: initialSession.sessionId,
      selection_id: selection.id,
      body: 'Make button emerald and rounded-full',
    });

    expect(output).toContain('### Zavorth Studio — Scoped Refinement Applied');
    expect(output).toContain('- **New Attempt Round**: `2`');
    expect(output).toContain('[cta-btn]');
    expect(output).toContain('Status: `applied`');

    const updatedSession = await sessionService.getOrCreate(initialSession.sessionId);
    expect(updatedSession.attempts).toHaveLength(2);
    expect(updatedSession.attempts[1]?.files[0]?.content).toContain('bg-emerald-500');
    expect(updatedSession.attempts[1]?.files[0]?.content).toContain('rounded-full');
  });

  it('lists comments for a session via action "list"', async () => {
    const { tool, selectionBridge, sessionService } = createTestHarness(tempDir);

    // Comments are owned by sessions through attempts: create the session
    // and anchor the selection to its active attempt so the "list" action
    // resolves the comment through the canonical attemptId -> session
    // relation instead of relying on a session-agnostic comment store.
    const session = await sessionService.create({ sessionId: 'canvas:session-list' });

    const selection = selectionBridge.parseSelectionPayload({
      id: 'sel_list_item',
      attemptId: session.activeAttemptId!,
      round: 1,
      tagName: 'div',
      stableId: 'feature-card',
    });

    await tool.execute({
      action: 'comment',
      session_id: session.sessionId,
      selection_id: selection.id,
      body: 'Review contrast ratio on feature card',
    });

    const output = await tool.execute({
      action: 'list',
      session_id: session.sessionId,
    });

    expect(output).toContain('### Zavorth Studio — Comments for Session `canvas:session-list`');
    expect(output).toContain('`feature-card`');
    expect(output).toContain('Review contrast ratio on feature card');
    expect(output).toContain('`open`');
  });

  it('dismisses a comment via action "dismiss"', async () => {
    const { tool, selectionBridge, commentService } = createTestHarness(tempDir);

    const selection = selectionBridge.parseSelectionPayload({
      id: 'sel_dismiss_item',
      tagName: 'button',
    });

    const comment = await commentService.createComment({
      sessionId: 'canvas:session-dismiss',
      selectionId: selection.id,
      body: 'Temporary comment',
    });

    const output = await tool.execute({
      action: 'dismiss',
      session_id: 'canvas:session-dismiss',
      comment_id: comment.id,
    });

    expect(output).toContain('### Zavorth Studio — Comment Dismissed');
    expect(output).toContain(comment.id);

    const reloaded = commentService.getComment(comment.id);
    expect(reloaded?.status).toBe('dismissed');
  });

  it('throws descriptive validation errors for missing parameters', async () => {
    const { tool } = createTestHarness(tempDir);

    await expect(tool.execute({ action: 'comment', session_id: '' })).rejects.toThrow(
      'Field "session_id" is required for zavorth_design_comment.',
    );

    await expect(
      tool.execute({ action: 'comment', session_id: 's1', selection_id: '', body: 'text' }),
    ).rejects.toThrow('Field "selection_id" is required to create an element-anchored comment.');

    await expect(
      tool.execute({ action: 'comment', session_id: 's1', selection_id: 'sel1', body: '' }),
    ).rejects.toThrow('Field "body" is required to create a comment.');
  });
});

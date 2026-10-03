import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesignDirectEditService } from '../../src/services/design/DesignDirectEditService.js';
import { CanvasSessionService } from '../../src/services/CanvasSessionService.js';
import { DesignSelectionBridge } from '../../src/services/design/DesignSelectionBridge.js';
import { ZavorthMutationPlaneService } from '../../src/services/ZavorthMutationPlaneService.js';
import type { CanvasPreviewServer } from '../../src/services/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../src/services/GlassBoxTraceService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createTestContext(tempDir: string) {
  const broadcastPatchMock = jest.fn();
  const broadcastTokensMock = jest.fn();

  const previewServer = {
    registerSession: jest.fn(async (session: { sessionId: string }) => `http://127.0.0.1:4040/canvas/${session.sessionId}`),
    getAttemptUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
    getPreviewUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
    getVariantUrl: jest.fn((sessionId: string, variantId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/variant/${variantId}`),
    broadcastPatch: broadcastPatchMock,
    broadcastTokens: broadcastTokensMock,
  };

  const traceService = {
    append: jest.fn(),
  };

  const sessionService = new CanvasSessionService(
    asPartial<CanvasPreviewServer>(previewServer),
    asPartial<GlassBoxTraceService>(traceService),
    { storageDir: path.join(tempDir, 'sessions'), enablePersistence: true },
  );

  const selectionBridge = new DesignSelectionBridge();

  const mutationPlane = new ZavorthMutationPlaneService({
    plansDir: path.join(tempDir, 'mutation-plans'),
  });

  const directEditService = new DesignDirectEditService({
    sessionService,
    previewServer: asPartial<CanvasPreviewServer>(previewServer),
    selectionBridge,
    mutationPlane,
  });

  return {
    sessionService,
    previewServer,
    selectionBridge,
    mutationPlane,
    directEditService,
    broadcastPatchMock,
  };
}

describe('DesignDirectEditService (Wave 5 - P7 Text & P8 Geometry / Global Apply)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-direct-edit-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('P7: performs surgical text replacement with plain-text sanitization at zero token cost', async () => {
    const { sessionService, directEditService, broadcastPatchMock } = createTestContext(tempDir);

    const initialHtml = `<!doctype html>
<html>
  <head>
    <title>Zavorth Test App</title>
  </head>
  <body>
    <header>
      <h1 data-zv-id="hero-heading">Welcome to the Platform</h1>
      <p id="hero-subtitle">Fast, secure and governed agents.</p>
    </header>
  </body>
</html>`;

    const session = await sessionService.create({
      summary: 'Initial attempt',
      files: [{ path: 'index.html', content: initialHtml }],
    });

    const maliciousInput = '<script>alert("xss")</script> Next Generation Intelligence <style>body{display:none}</style>';
    const result = await directEditService.editText({
      sessionId: session.sessionId,
      targetAnchor: 'hero-heading',
      newText: maliciousInput,
      author: 'designer_user',
    });

    expect(result.round).toBe(2);
    expect(result.usage.totalTokens).toBe(0);
    expect(result.usage.estimatedCostUsd).toBe(0.0);
    expect(result.textEdit.sanitized).toBe(true);
    expect(result.textEdit.newText).toBe('Next Generation Intelligence');

    const updatedSession = await sessionService.getOrCreate(session.sessionId);
    const latestAttempt = updatedSession!.attempts[updatedSession!.attempts.length - 1]!;
    const updatedHtml = latestAttempt.files.find((f) => f.path === 'index.html')!.content;

    expect(updatedHtml).toContain('<h1 data-zv-id="hero-heading">Next Generation Intelligence</h1>');
    expect(updatedHtml).not.toContain('<script>');
    expect(updatedHtml).not.toContain('<style>');

    expect(broadcastPatchMock).toHaveBeenCalledWith(session.sessionId, expect.objectContaining({
      type: 'text-update',
      stableId: 'hero-heading',
      newText: 'Next Generation Intelligence',
      round: 2,
    }));
  });

  it('P8: applies geometry deltas in-frame and commits permanently with zero tokens', async () => {
    const { sessionService, directEditService, broadcastPatchMock } = createTestContext(tempDir);

    const initialHtml = `<!doctype html>
<html>
  <head><title>Geometry Test</title></head>
  <body>
    <button data-zv-id="action-btn" class="btn">Click me</button>
  </body>
</html>`;

    const session = await sessionService.create({
      summary: 'Initial attempt',
      files: [{ path: 'index.html', content: initialHtml }],
    });

    // 1. Live in-frame geometry adjustment (no commit)
    const liveResult = await directEditService.applyGeometry({
      sessionId: session.sessionId,
      targetAnchor: 'action-btn',
      delta: { width: 240, height: 56, x: 12, y: 8 },
      commit: false,
    });

    expect(liveResult.normalizedStyles.width).toBe('240px');
    expect(liveResult.normalizedStyles.height).toBe('56px');
    expect(liveResult.normalizedStyles.transform).toBe('translate(12px, 8px)');
    expect(liveResult.committedAttemptId).toBeNull();
    expect(broadcastPatchMock).toHaveBeenCalledTimes(1);

    // 2. Commit geometry permanently to HTML
    const commitResult = await directEditService.applyGeometry({
      sessionId: session.sessionId,
      targetAnchor: 'action-btn',
      delta: { width: 280, height: 64, margin: 'var(--zv-spacing-lg)' },
      commit: true,
      summary: 'Expanded CTA button bounds',
    });

    expect(commitResult.committedAttemptId).toBeDefined();
    expect(commitResult.round).toBe(2);
    expect(commitResult.usage.totalTokens).toBe(0);

    const updatedSession = await sessionService.getOrCreate(session.sessionId);
    const latestAttempt = updatedSession!.attempts[updatedSession!.attempts.length - 1]!;
    const updatedHtml = latestAttempt.files[0]!.content;

    expect(updatedHtml).toContain('width: 280px');
    expect(updatedHtml).toContain('height: 64px');
    expect(updatedHtml).toContain('margin: var(--zv-spacing-lg)');
  });

  it('P8: accurately computes alignment snap guides against sibling bounds', () => {
    const { directEditService } = createTestContext(tempDir);

    const targetRect = { x: 102, y: 50, width: 200, height: 40 };
    const siblingRects = [
      { x: 100, y: 150, width: 200, height: 60 }, // Left edge ~2px away (snap candidate)
      { x: 500, y: 52, width: 120, height: 40 },  // Top edge ~2px away (snap candidate)
      { x: 800, y: 900, width: 50, height: 50 },  // Far away (not a candidate)
    ];

    const guides = directEditService.computeAlignGuides({
      targetRect,
      siblingRects,
      snapThreshold: 5,
    });

    expect(guides.length).toBeGreaterThanOrEqual(2);

    const leftSnap = guides.find((g) => g.label === 'Align Left');
    expect(leftSnap).toBeDefined();
    expect(leftSnap!.position).toBe(100);
    expect(leftSnap!.snapDistance).toBe(2);

    const topSnap = guides.find((g) => g.label === 'Align Top');
    expect(topSnap).toBeDefined();
    expect(topSnap!.position).toBe(52);
    expect(topSnap!.snapDistance).toBe(2);
  });

  it('P8: executes governed global apply across elements with mutation plan and zero tokens', async () => {
    const { sessionService, directEditService } = createTestContext(tempDir);

    const initialHtml = `<!doctype html>
<html>
  <head>
    <style>
      :root {
        --zv-primary: #3b82f6;
      }
    </style>
  </head>
  <body>
    <button class="px-4 py-2 bg-blue-500 rounded-sm">Submit</button>
    <button class="px-4 py-2 bg-blue-500 rounded-sm">Cancel</button>
    <a href="#" class="px-4 py-2 bg-blue-500 rounded-sm">Explore</a>
  </body>
</html>`;

    const session = await sessionService.create({
      summary: 'Initial attempt',
      files: [{ path: 'index.html', content: initialHtml }],
    });

    const globalResult = await directEditService.applyGlobal({
      sessionId: session.sessionId,
      tokenKey: '--zv-primary',
      tokenValue: '#10b981',
      classTransform: {
        remove: ['bg-blue-500', 'rounded-sm'],
        add: ['bg-emerald-500', 'rounded-xl'],
      },
      requireApproval: true,
      userApproved: true,
      summary: 'Migrate button styling from blue/sharp to emerald/rounded',
    });

    expect(globalResult.round).toBe(2);
    expect(globalResult.isApproved).toBe(true);
    expect(globalResult.matchedElementsCount).toBeGreaterThan(0);
    expect(globalResult.mutationPlanId).toBeDefined();
    expect(globalResult.usage.totalTokens).toBe(0);

    const updatedSession = await sessionService.getOrCreate(session.sessionId);
    const latestAttempt = updatedSession!.attempts[updatedSession!.attempts.length - 1]!;
    const updatedHtml = latestAttempt.files[0]!.content;

    expect(updatedHtml).toContain('--zv-primary: #10b981;');
    expect(updatedHtml).toContain('class="px-4 py-2 bg-emerald-500 rounded-xl"');
    expect(updatedHtml).not.toContain('bg-blue-500');
    expect(updatedHtml).not.toContain('rounded-sm');
  });

  it('P8: holds global apply in pending state when requireApproval is true without approval', async () => {
    const { sessionService, directEditService } = createTestContext(tempDir);

    const initialHtml = `<!doctype html>
<html><body><button class="bg-blue-500">Submit</button></body></html>`;

    const session = await sessionService.create({
      summary: 'Initial attempt',
      files: [{ path: 'index.html', content: initialHtml }],
    });

    const pendingResult = await directEditService.applyGlobal({
      sessionId: session.sessionId,
      classTransform: { remove: ['bg-blue-500'], add: ['bg-emerald-500'] },
      requireApproval: true,
      userApproved: false,
    });

    expect(pendingResult.isApproved).toBe(false);
    expect(pendingResult.round).toBe(1);
    expect(pendingResult.newAttemptId).toBe(session.activeAttemptId);
    expect(pendingResult.mutationPlanId).toBeDefined();

    const sessionAfter = await sessionService.getOrCreate(session.sessionId);
    expect(sessionAfter?.attempts.length).toBe(1);
  });
});

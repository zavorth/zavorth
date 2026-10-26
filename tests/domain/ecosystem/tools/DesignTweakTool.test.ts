import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesignTweakTool } from '../../../../src/domain/ecosystem/tools/DesignTweakTool.js';
import { DesignTweakService } from '../../../../src/domain/surface/design/DesignTweakService.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createTestHarness(tempDir: string) {
  const broadcastTokensMock = jest.fn();
  const broadcastPatchMock = jest.fn();

  const previewServer = {
    registerSession: jest.fn(async (session: { sessionId: string }) => `http://127.0.0.1:4040/canvas/${session.sessionId}`),
    getAttemptUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
    broadcastTokens: broadcastTokensMock,
    broadcastPatch: broadcastPatchMock,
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

  const tweakService = new DesignTweakService({
    sessionService,
    previewServer: asPartial<CanvasPreviewServer>(previewServer),
  });

  const tool = new DesignTweakTool({
    service: tweakService,
  });

  return { sessionService, previewServer, broadcastTokensMock, broadcastPatchMock, tweakService, tool };
}

describe('DesignTweakTool (Wave 4 - zavorth_design_tweak)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-tool-tweak-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('exposes accurate tool metadata and parameters schema', () => {
    const { tool } = createTestHarness(tempDir);
    expect(tool.name).toBe('zavorth_design_tweak');
    expect(tool.description).toContain('Inspects, live-tweaks at 60fps, and commits');
    expect(tool.parameters.properties.action.enum).toEqual(['get', 'tweak', 'commit']);
    expect(tool.parameters.required).toEqual(['action', 'session_id']);
  });

  it('inspects tweakable sliders via action "get"', async () => {
    const { tool, sessionService } = createTestHarness(tempDir);

    const session = await sessionService.create({
      summary: 'Inspectable prototype',
      files: [{ path: 'index.html', content: '<html><head></head><body><h1>Hi</h1></body></html>', mimeType: 'text/html' }],
    });

    const output = await tool.execute({
      action: 'get',
      session_id: session.sessionId,
    });

    expect(output).toContain('### Zavorth Studio — Tweakable Token Sliders (Zero Token Cost)');
    expect(output).toContain(session.sessionId);
    expect(output).toContain('`--zv-primary`');
    expect(output).toContain('`--zv-bg`');
    expect(output).toContain('`--zv-radius-md`');
  });

  it('pushes live adjustments at 60fps via action "tweak"', async () => {
    const { tool, broadcastTokensMock } = createTestHarness(tempDir);

    const output = await tool.execute({
      action: 'tweak',
      session_id: 'canvas:session-live',
      tweaks: {
        '--zv-primary': '#a855f7',
        'spacing.md': '24px',
      },
    });

    expect(output).toContain('### Zavorth Studio — Live Token Tweak Pushed (60fps Physics)');
    expect(output).toContain('`canvas:session-live`');
    expect(output).toContain('$0.00 USD (0 tokens consumed)');
    expect(output).toContain('`--zv-primary`: **#a855f7**');
    expect(output).toContain('`--zv-spacing-md`: **24px**');

    expect(broadcastTokensMock).toHaveBeenCalledWith('canvas:session-live', {
      '--zv-primary': '#a855f7',
      '--zv-spacing-md': '24px',
    });
  });

  it('commits tweaks permanently into Round N+1 attempt via action "commit"', async () => {
    const { tool, sessionService, broadcastPatchMock } = createTestHarness(tempDir);

    const initialHtml = `<!doctype html><html><head><style>:root { --zv-primary: #00e88f; }</style></head><body>Main</body></html>`;
    const session = await sessionService.create({
      summary: 'Round 1 design',
      files: [{ path: 'index.html', content: initialHtml, mimeType: 'text/html' }],
    });

    const output = await tool.execute({
      action: 'commit',
      session_id: session.sessionId,
      tweaks: {
        '--zv-primary': '#f43f5e',
      },
      summary: 'Shifted brand accent to rose',
    });

    expect(output).toContain('### Zavorth Studio — Token Tweaks Committed to Round N+1');
    expect(output).toContain('- **New Attempt Round**: `2`');
    expect(output).toContain('$0.00 USD (0 tokens consumed)');
    expect(output).toContain('Shifted brand accent to rose');
    expect(output).toContain('`--zv-primary`: **#f43f5e**');

    const updatedSession = await sessionService.getOrCreate(session.sessionId);
    expect(updatedSession.attempts).toHaveLength(2);
    expect(updatedSession.attempts[1]?.files[0]?.content).toContain('--zv-primary: #f43f5e;');
    expect(broadcastPatchMock).toHaveBeenCalled();
  });

  it('throws descriptive validation errors for missing arguments', async () => {
    const { tool } = createTestHarness(tempDir);

    await expect(tool.execute({ action: 'get', session_id: '' })).rejects.toThrow(
      'Field "session_id" is required for zavorth_design_tweak.',
    );

    await expect(
      tool.execute({ action: 'tweak', session_id: 's1', tweaks: {} }),
    ).rejects.toThrow('Field "tweaks" must contain at least one token key-value pair to tweak.');
  });
});

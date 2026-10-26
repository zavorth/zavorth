import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesignTweakService } from '../../../../src/domain/surface/design/DesignTweakService.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createTestContext(tempDir: string) {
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

  return { sessionService, previewServer, broadcastTokensMock, broadcastPatchMock, tweakService };
}

describe('DesignTweakService (Wave 4 - G12 Zero-Token Sliders)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-tweak-service-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('discovers tweakable token descriptors with categories, ranges, and control types', async () => {
    const { sessionService, tweakService } = createTestContext(tempDir);

    const initialHtml = `<!doctype html>
<html>
<head>
  <style>
    :root {
      --zv-bg: #0b1510;
      --zv-primary: #10b981;
      --zv-spacing-md: 20px;
      --zv-radius-md: 12px;
    }
  </style>
</head>
<body><h1>App</h1></body>
</html>`;

    const session = await sessionService.create({
      summary: 'Dashboard prototype',
      files: [{ path: 'index.html', content: initialHtml, mimeType: 'text/html' }],
    });

    const descriptors = await tweakService.getTweakableTokens(session.sessionId);
    expect(descriptors.length).toBeGreaterThanOrEqual(15);

    const primaryColor = descriptors.find((d) => d.cssVar === '--zv-primary');
    expect(primaryColor).toBeDefined();
    expect(primaryColor?.value).toBe('#10b981');
    expect(primaryColor?.controlType).toBe('color-picker');

    const spacingMd = descriptors.find((d) => d.cssVar === '--zv-spacing-md');
    expect(spacingMd).toBeDefined();
    expect(spacingMd?.value).toBe('20px');
    expect(spacingMd?.controlType).toBe('slider');
    expect(spacingMd?.range?.unit).toBe('px');

    const radiusMd = descriptors.find((d) => d.cssVar === '--zv-radius-md');
    expect(radiusMd).toBeDefined();
    expect(radiusMd?.value).toBe('12px');
    expect(radiusMd?.range?.max).toBe(32);
  });

  it('applies live 60fps tweaks with zero token consumption and normalizes token keys', () => {
    const { tweakService, broadcastTokensMock } = createTestContext(tempDir);

    const result = tweakService.applyLiveTweak('canvas:session-tweak', {
      'color.primary': '#38bdf8',
      '--zv-radius-md': '14px',
      'spacing.lg': '28px',
    });

    expect(result.appliedCount).toBe(3);
    expect(result.normalizedTweaks['--zv-primary']).toBe('#38bdf8');
    expect(result.normalizedTweaks['--zv-radius-md']).toBe('14px');
    expect(result.normalizedTweaks['--zv-spacing-lg']).toBe('28px');
    expect(broadcastTokensMock).toHaveBeenCalledWith('canvas:session-tweak', result.normalizedTweaks);
  });

  it('permanently commits tweaks into :root CSS generating Round N+1 attempt at zero cost', async () => {
    const { sessionService, tweakService, broadcastPatchMock } = createTestContext(tempDir);

    const initialHtml = `<!doctype html>
<html>
<head>
  <style>
    :root {
      --zv-bg: #07140f;
      --zv-primary: #00e88f;
      --zv-radius-md: 8px;
    }
  </style>
</head>
<body><button class="bg-[var(--zv-primary)]">Click</button></body>
</html>`;

    const session = await sessionService.create({
      summary: 'Initial attempt',
      files: [{ path: 'index.html', content: initialHtml, mimeType: 'text/html' }],
    });

    const commitResult = await tweakService.commitTweaks({
      sessionId: session.sessionId,
      tweaks: {
        'color.primary': '#06b6d4',
        'radius.md': '16px',
      },
      summary: 'Adjusted primary color to cyan and radius to 16px',
    });

    expect(commitResult.round).toBe(2);
    expect(commitResult.tokensCommitted['--zv-primary']).toBe('#06b6d4');
    expect(commitResult.tokensCommitted['--zv-radius-md']).toBe('16px');
    expect(commitResult.usage.totalTokens).toBe(0);
    expect(commitResult.usage.estimatedCostUsd).toBe(0.0);

    const updatedSession = await sessionService.getOrCreate(session.sessionId);
    expect(updatedSession.attempts).toHaveLength(2);
    const updatedHtml = updatedSession.attempts[1]?.files[0]?.content ?? '';
    expect(updatedHtml).toContain('--zv-primary: #06b6d4;');
    expect(updatedHtml).toContain('--zv-radius-md: 16px;');
    expect(updatedHtml).toContain('--zv-bg: #07140f;');

    expect(broadcastPatchMock).toHaveBeenCalledWith(
      session.sessionId,
      expect.objectContaining({
        sessionId: session.sessionId,
        round: 2,
        tokens: commitResult.tokensCommitted,
      }),
    );
  });
});

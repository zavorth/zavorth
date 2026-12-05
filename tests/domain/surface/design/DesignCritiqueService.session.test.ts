import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DesignCritiqueService,
  calculateContrastRatio,
} from '../../../../src/domain/surface/design/DesignCritiqueService.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import { CanvasScreenshotService } from '../../../../src/domain/surface/design/CanvasScreenshotService.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createTestContext(tempDir: string) {
  const previewServer = {
    registerSession: jest.fn(async (session: { sessionId: string }) => `http://127.0.0.1:4040/canvas/${session.sessionId}`),
    getAttemptUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
    getPreviewUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
  };

  const traceService = {
    append: jest.fn(),
  };

  const sessionService = new CanvasSessionService(
    asPartial<CanvasPreviewServer>(previewServer),
    asPartial<GlassBoxTraceService>(traceService),
    { storageDir: path.join(tempDir, 'sessions'), enablePersistence: true },
  );

  const screenshotService = new CanvasScreenshotService({
    sessionService,
    previewServer: asPartial<CanvasPreviewServer>(previewServer),
    // The critique path only needs a deterministic artifact; booting a real
    // headless browser here would make the unit test depend on Chromium.
    screenshotRenderer: async () => Buffer.from('89504e470d0a1a0a', 'hex'),
  });

  const critiqueService = new DesignCritiqueService({
    sessionService,
    screenshotService,
  });

  return { sessionService, critiqueService };
}

describe('DesignCritiqueService (Wave 6 - P10 A11y Audit & Contrast Engine)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-critique-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('mathematically calculates WCAG relative contrast ratios accurately', () => {
    // Black on white should be 21:1
    const blackWhite = calculateContrastRatio('#000000', '#ffffff');
    expect(blackWhite).toBe(21.0);

    // White on white should be 1:1
    const whiteWhite = calculateContrastRatio('#ffffff', '#ffffff');
    expect(whiteWhite).toBe(1.0);

    // Light gray (#cccccc) on white (#ffffff) fails WCAG AA (should be ~1.6:1)
    const lowContrast = calculateContrastRatio('#cccccc', '#ffffff');
    expect(lowContrast).toBeLessThan(2.0);
    expect(lowContrast).toBeGreaterThan(1.4);

    // Dark blue (#1e3a8a) on white (#ffffff) passes WCAG AAA (> 7:1)
    const highContrast = calculateContrastRatio('#1e3a8a', '#ffffff');
    expect(highContrast).toBeGreaterThan(8.0);
  });

  it('performs deterministic a11y audit identifying contrast, tap targets, and semantic issues', () => {
    const { critiqueService } = createTestContext(tempDir);

    const problematicHtml = `<!doctype html>
<html>
  <head>
    <!-- Missing title -->
  </head>
  <body>
    <h1>Top Heading</h1>
    <h3>Skipped to H3</h3>
    <img src="banner.png"> <!-- Missing alt -->
    <button class="px-1 py-0.5 text-xs">Small Button</button> <!-- Small tap target -->
    <p style="color: #cccccc; background-color: #ffffff">Hard to read copy</p>
  </body>
</html>`;

    const audit = critiqueService.auditA11y(problematicHtml);

    expect(audit.passed).toBe(false);
    expect(audit.score).toBeLessThan(75);

    expect(audit.contrastIssues.length).toBeGreaterThan(0);
    expect(audit.contrastIssues[0]!.contrastRatio).toBeLessThan(4.5);

    expect(audit.semanticIssues.some((s) => s.issue.includes('<title>'))).toBe(true);
    expect(audit.semanticIssues.some((s) => s.issue.includes('alt attribute'))).toBe(true);
    expect(audit.semanticIssues.some((s) => s.issue.includes('Skipped heading'))).toBe(true);

    expect(audit.tapTargetIssues.length).toBeGreaterThan(0);
  });

  it('runs critique loop with vision plane integration and applies deterministic auto-fixes at zero tokens', async () => {
    const { sessionService, critiqueService } = createTestContext(tempDir);

    const initialHtml = `<!doctype html>
<html>
  <head>
    <!-- No title -->
  </head>
  <body>
    <h1>Product Showcase</h1>
    <img src="preview.jpg">
    <button class="px-1 py-0.5 text-xs">Buy</button>
  </body>
</html>`;

    const session = await sessionService.create({
      summary: 'Storefront prototype',
      files: [{ path: 'index.html', content: initialHtml }],
    });

    const result = await critiqueService.critique({
      sessionId: session.sessionId,
      captureScreenshot: true,
      autoFix: true,
    });

    expect(result.visionArtifactRef).toBeDefined();
    expect(result.autoFixApplied).toBe(true);
    expect(result.autoFixAttemptId).toBeDefined();
    expect(result.round).toBe(2);
    expect(result.usage.totalTokens).toBe(0);

    const updatedSession = await sessionService.getOrCreate(session.sessionId);
    const latestAttempt = updatedSession!.attempts[updatedSession!.attempts.length - 1]!;
    const fixedHtml = latestAttempt.files[0]!.content;

    expect(fixedHtml).toContain('<title>Zavorth Studio Prototype</title>');
    expect(fixedHtml).toContain('alt=""');
    expect(fixedHtml).toContain('min-h-[44px]');
  });
});

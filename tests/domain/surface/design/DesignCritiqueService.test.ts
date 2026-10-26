import {
  DesignCritiqueService,
  calculateContrastRatio,
  relativeLuminance,
  parseColor,
  sRgbChannelLuminance,
} from '../../../../src/domain/surface/design/DesignCritiqueService.js';
import type { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasScreenshotService } from '../../../../src/domain/surface/design/CanvasScreenshotService.js';
import type { CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('DesignCritiqueService (Deterministic WCAG 2.1 & Design System Heuristics)', () => {
  describe('Mathematical WCAG 2.1 Contrast Engine', () => {
    it('calculates sRGB gamma linearization and relative luminance deterministically', () => {
      // Black (0, 0, 0)
      expect(relativeLuminance(0, 0, 0)).toBe(0);

      // White (255, 255, 255)
      expect(relativeLuminance(255, 255, 255)).toBeCloseTo(1.0, 4);

      // sRGB threshold test (<= 0.04045 vs > 0.04045)
      expect(sRgbChannelLuminance(5)).toBeCloseTo((5 / 255) / 12.92, 5);
      expect(sRgbChannelLuminance(128)).toBeCloseTo(Math.pow(((128 / 255) + 0.055) / 1.055, 2.4), 5);
    });

    it('parses colors in hex (3, 4, 6, 8 digits), rgb, rgba, and named formats', () => {
      expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
      expect(parseColor('#000000')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
      expect(parseColor('#10b981')).toEqual({ r: 16, g: 185, b: 129, a: 1 });
      expect(parseColor('rgb(255, 0, 128)')).toEqual({ r: 255, g: 0, b: 128, a: 1 });
      expect(parseColor('rgba(15, 23, 42, 0.5)')).toEqual({ r: 15, g: 23, b: 42, a: 0.5 });
      expect(parseColor('white')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    });

    it('computes exact contrast ratios compliant with WCAG 2.1', () => {
      // Black on White = 21:1
      expect(calculateContrastRatio('#000000', '#ffffff')).toBe(21.0);
      expect(calculateContrastRatio('#ffffff', '#ffffff')).toBe(1.0);

      // Low contrast gray-400 on white: fails 4.5:1
      const lowRatio = calculateContrastRatio('#9ca3af', '#ffffff');
      expect(lowRatio).toBeLessThan(4.5);
      expect(lowRatio).toBeGreaterThan(1.8);

      // Slate-900 on white: passes AAA (>= 7.0:1)
      const highRatio = calculateContrastRatio('#0f172a', '#ffffff');
      expect(highRatio).toBeGreaterThan(12.0);

      // Cyberpunk primary on dark surface: passes AAA
      const cyberRatio = calculateContrastRatio('#00e88f', '#07140f');
      expect(cyberRatio).toBeGreaterThan(10.0);
    });
  });

  describe('In-Memory Performance & Execution (< 15ms)', () => {
    it('executes full audit over prototype HTML in under 15ms', () => {
      const service = new DesignCritiqueService({
        sessionService: asPartial<CanvasSessionService>({}),
      });

      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>Fintech App</title>
          </head>
          <body>
            <h1 class="text-2xl font-bold">Account Overview</h1>
            <p style="color: #9ca3af; background-color: #ffffff">Muted balance preview</p>
            <button data-zv-id="zv-send-btn" class="text-xs py-0.5 px-2 bg-blue-500">Send</button>
            <div data-zv-id="zv-card" style="margin-top: 17px; border-radius: 7px; padding: 13px;">
              Card content
            </div>
            <img src="/avatar.png" alt="User avatar" />
          </body>
        </html>
      `;

      const start = performance.now();
      const audit = service.auditA11y(html);
      const elapsed = performance.now() - start;

      expect(elapsed).toBeLessThan(15); // Sub-15ms guaranteed
      expect(audit.score).toBeDefined();
      expect(audit.issues).toBeDefined();
    });
  });

  describe('Auditing Heuristics: Contrast, Touch Targets, and Anti-Magic Values', () => {
    const service = new DesignCritiqueService({
      sessionService: asPartial<CanvasSessionService>({}),
    });

    it('identifies low-contrast text and recommends compliant colors with autoFixPayload', () => {
      const html = `
        <div style="background-color: #ffffff">
          <p data-zv-id="zv-muted-text" style="color: #9ca3af; background-color: #ffffff">Low contrast text</p>
        </div>
      `;

      const audit = service.auditA11y(html);

      expect(audit.contrastIssues.length).toBeGreaterThan(0);
      const issue = audit.issues?.find((i) => i.category === 'contrast');
      expect(issue).toBeDefined();
      expect(issue?.targetElementId).toBe('zv-muted-text');
      expect(issue?.currentValue).toBe('#9ca3af');
      expect(issue?.suggestedValue).toBe('#111827');
      expect(issue?.autoFixPayload).toBeDefined();
      expect(issue?.autoFixPayload?.action).toBe('apply_geometry');
      expect(issue?.autoFixPayload?.delta).toEqual({ color: '#111827' });
    });

    it('identifies mobile touch targets smaller than 44px (Apple HIG) and 48px (Android)', () => {
      const html = `
        <div>
          <button data-zv-id="zv-icon-btn" class="h-6 w-6">x</button>
          <a data-zv-id="zv-link-btn" class="py-0.5 text-xs">Help</a>
        </div>
      `;

      // Apple HIG check (44px)
      const auditApple = service.auditA11y(html, { chassis: 'iphone-17-pro' });
      const targetApple = auditApple.tapTargetIssues.find((t) => t.targetElementId === 'zv-icon-btn');
      expect(targetApple).toBeDefined();
      expect(targetApple?.minimumDimension).toBe(44);

      const issueApple = auditApple.issues?.find((i) => i.targetElementId === 'zv-icon-btn' && i.category === 'touch_target');
      expect(issueApple).toBeDefined();
      expect(issueApple?.suggestedValue).toContain('min-h-[44px]');
      expect(issueApple?.autoFixPayload?.classTransform?.add).toContain('min-h-[44px]');

      // Android Material check (48px)
      const auditAndroid = service.auditA11y(html, { chassis: 'galaxy-s26-ultra' });
      const targetAndroid = auditAndroid.tapTargetIssues.find((t) => t.targetElementId === 'zv-icon-btn');
      expect(targetAndroid?.minimumDimension).toBe(48);
    });

    it('identifies arbitrary magic values in styles and suggests closest canonical token scale', () => {
      const html = `
        <div data-zv-id="zv-box" style="margin-top: 17px; border-radius: 7px; padding: 13px;">
          Aligned content
        </div>
      `;

      const audit = service.auditA11y(html);
      const tokenIssues = audit.issues?.filter((i) => i.category === 'token_consistency') || [];

      // 17px margin-top -> closest 16px (mt-4)
      const marginIssue = tokenIssues.find((i) => i.message.includes('margin-top'));
      expect(marginIssue).toBeDefined();
      expect(marginIssue?.currentValue).toBe('17px');
      expect(marginIssue?.suggestedValue).toBe('16px');
      expect(marginIssue?.autoFixPayload?.delta).toEqual({ 'margin-top': '16px' });

      // 7px border-radius -> closest standard 6px (rounded-md)
      const radiusIssue = tokenIssues.find((i) => i.message.includes('border radius'));
      expect(radiusIssue).toBeDefined();
      expect(radiusIssue?.currentValue).toBe('7px');
      expect(radiusIssue?.suggestedValue).toBe('6px');
      expect(radiusIssue?.autoFixPayload?.delta).toEqual({ 'border-radius': '6px' });
    });
  });

  describe('Deterministic Zero-Token Auto-Fix Engine', () => {
    it('applies surgical corrections directly to markup without LLM tokens', () => {
      const service = new DesignCritiqueService({
        sessionService: asPartial<CanvasSessionService>({}),
      });

      const rawHtml = `
        <!DOCTYPE html>
        <html>
          <head></head>
          <body>
            <button class="text-xs bg-blue-500">Click me</button>
            <p style="color: #9ca3af; background-color: #ffffff">Unreadable</p>
            <img src="/pic.png">
          </body>
        </html>
      `;

      const audit = service.auditA11y(rawHtml);
      const fixResult = service.applyDeterministicA11yFixes(rawHtml, audit.issues);

      expect(fixResult.modified).toBe(true);
      expect(fixResult.diffs.length).toBeGreaterThanOrEqual(3);

      // Title injected
      expect(fixResult.fixedHtml).toContain('<title>Zavorth Studio Prototype</title>');

      // Alt tag added to img
      expect(fixResult.fixedHtml).toContain('<img src="/pic.png" alt="">');

      // Tap target expanded
      expect(fixResult.fixedHtml).toContain('min-h-[44px] min-w-[44px]');

      // Low contrast color replaced
      expect(fixResult.fixedHtml).toContain('#111827');
      expect(fixResult.fixedHtml).not.toContain('#9ca3af');
    });

    it('integrates with CanvasSessionService to record Round N+1 on autoFix: true', async () => {
      let addedAttemptPayload: unknown = null;
      const testSession: CanvasSessionSnapshot = {
        sessionId: 'session-critique-autofix',
        engineId: 'lite',
        sandboxRunId: null,
        activeAttemptId: 'att-1',
        attempts: [
          {
            id: 'att-1',
            round: 1,
            status: 'ready',
            summary: 'Initial Attempt',
            sandboxWorkspace: null,
            files: [
              {
                path: 'index.html',
                content: '<html><head></head><body><button class="text-xs">Go</button></body></html>',
                mimeType: 'text/html',
              },
            ],
            diffs: [],
            logs: [],
            previewUrl: null,
            createdAt: new Date().toISOString(),
          },
        ],
        files: [],
        diffs: [],
        logs: [],
        previewUrl: null,
        egressEvents: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const mockSessionService = asPartial<CanvasSessionService>({
        getOrCreate: async () => testSession,
        addAttempt: async (payload: unknown) => {
          addedAttemptPayload = payload;
          return {
            ...testSession,
            attempts: [
              ...testSession.attempts,
              {
                id: 'att-2',
                round: 2,
                status: 'ready',
                summary: 'Auto-fixed accessibility',
                sandboxWorkspace: null,
                files: [],
                diffs: [],
                logs: [],
                previewUrl: null,
                createdAt: new Date().toISOString(),
              },
            ],
          };
        },
      });

      const service = new DesignCritiqueService({
        sessionService: mockSessionService,
        screenshotService: asPartial<CanvasScreenshotService>({
          capture: async () => ({
            artifactRef: null,
            promptInjectionDetected: false,
          }),
        }),
      });

      const result = await service.critique({
        sessionId: 'session-critique-autofix',
        captureScreenshot: false,
        autoFix: true,
      });

      expect(result.autoFixApplied).toBe(true);
      expect(result.autoFixAttemptId).toBe('att-2');
      expect(result.round).toBe(2);
      expect(result.usage.totalTokens).toBe(0);
      expect(result.usage.estimatedCostUsd).toBe(0.0);
      expect(addedAttemptPayload).toBeDefined();
    });
  });
});

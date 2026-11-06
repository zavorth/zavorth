import { ChannelStudioBridgeService } from '../../../../src/domain/surface/design/ChannelStudioBridgeService.js';
import type { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasShareLinkService } from '../../../../src/domain/surface/design/CanvasShareLinkService.js';
import type { CanvasScreenshotService, CapturedScreenshotResult } from '../../../../src/domain/surface/design/CanvasScreenshotService.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';
import type { CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';
import { type CanvasShareLink } from '../../../../src/domain/ecosystem/application/contracts/CanvasShareLinkContract.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('ChannelStudioBridgeService (Omnichannel Affordance Bridge)', () => {
  const testSessionId = 'session-omnichannel-test';
  const testAttemptId = 'attempt-alpha-1';

  const mockSession: CanvasSessionSnapshot = {
    sessionId: testSessionId,
    engineId: 'lite',
    sandboxRunId: null,
    activeAttemptId: testAttemptId,
    attempts: [
      {
        id: testAttemptId,
        round: 1,
        status: 'ready',
        summary: 'Fintech Dashboard Mobile Screen',
        sandboxWorkspace: null,
        files: [{ path: 'index.html', content: '<div>Fintech</div>', mimeType: 'text/html' }],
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

  const mockShareLink: CanvasShareLink = {
    token: 'zvsh_test_token_123',
    sessionId: testSessionId,
    attemptId: testAttemptId,
    permission: 'view',
    shareableUrl: 'http://127.0.0.1:4040/session/session-omnichannel-test/share/zvsh_test_token_123',
    createdBy: 'test-agent',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 1800000).toISOString(),
    revoked: false,
    accessCount: 0,
  };

  const mockScreenshotResult: CapturedScreenshotResult = {
    sessionId: testSessionId,
    attemptId: testAttemptId,
    viewport: { width: 393, height: 852, name: 'iphone-17-pro' },
    base64Data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=',
    mimeType: 'image/png',
    artifactRef: {
      artifactId: 'art-1',
      storageUri: 'file:///tmp/snap.png',
      sha256: 'abc',
      mimeType: 'image/png',
      byteLength: 100,
      capturedAt: new Date().toISOString(),
    },
    policyDecision: {
      allowed: true,
      riskLevel: 'low',
      reasons: [],
      timestamp: new Date().toISOString(),
    },
    observations: [],
    promptInjectionDetected: false,
    capturedAt: new Date().toISOString(),
  };

  it('dispatches to rich channel (Telegram) with image block and native inline keyboard without channel if/else', async () => {
    const sessionServiceMock = asPartial<CanvasSessionService>({
      getOrCreate: jest.fn().mockResolvedValue(mockSession),
    });
    const shareLinkServiceMock = asPartial<CanvasShareLinkService>({
      createShareLink: jest.fn().mockResolvedValue(mockShareLink),
    });
    const captureMock = jest.fn().mockResolvedValue(mockScreenshotResult);
    const screenshotServiceMock = asPartial<CanvasScreenshotService>({
      capture: captureMock,
    });
    const traceServiceMock = asPartial<GlassBoxTraceService>({
      append: jest.fn(),
    });

    const bridge = new ChannelStudioBridgeService({
      sessionService: sessionServiceMock,
      shareLinkService: shareLinkServiceMock,
      screenshotService: screenshotServiceMock,
      traceService: traceServiceMock,
    });

    const result = await bridge.dispatchStudioPreview({
      sessionId: testSessionId,
      channel: 'telegram',
      device: 'iphone-17-pro',
      ttlMinutes: 30,
    });

    expect(shareLinkServiceMock.createShareLink).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: testSessionId,
        attemptId: testAttemptId,
        ttlMs: 30 * 60 * 1000,
      }),
    );
    expect(captureMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: testSessionId,
        attemptId: testAttemptId,
        viewport: expect.objectContaining({ name: 'iphone-17-pro', width: 393, height: 852 }),
      }),
    );

    expect(result.screenshotDegraded).toBe(false);
    expect(result.screenshot).not.toBeNull();
    expect(result.surfaceProfile.renderTarget).toBe('telegram');

    // Surface blocks include image and text
    expect(result.surfaceResponse.blocks.some((b) => b.kind === 'image')).toBe(true);
    expect(result.surfaceResponse.blocks.some((b) => b.kind === 'text')).toBe(true);

    // Native rendered Telegram keyboard should contain actions
    const nativePayload = result.renderedResponse.native as { replyMarkup?: { inline_keyboard?: unknown[][] } };
    expect(nativePayload.replyMarkup?.inline_keyboard).toBeDefined();
    expect(nativePayload.replyMarkup?.inline_keyboard?.length).toBeGreaterThan(0);
  });

  it('dispatches to text-only channel (plain / CLI) with numbered text fallback and no screenshot call', async () => {
    const sessionServiceMock = asPartial<CanvasSessionService>({
      getOrCreate: jest.fn().mockResolvedValue(mockSession),
    });
    const shareLinkServiceMock = asPartial<CanvasShareLinkService>({
      createShareLink: jest.fn().mockResolvedValue(mockShareLink),
    });
    const captureMock = jest.fn();
    const screenshotServiceMock = asPartial<CanvasScreenshotService>({
      capture: captureMock,
    });

    const bridge = new ChannelStudioBridgeService({
      sessionService: sessionServiceMock,
      shareLinkService: shareLinkServiceMock,
      screenshotService: screenshotServiceMock,
    });

    const result = await bridge.dispatchStudioPreview({
      sessionId: testSessionId,
      channel: 'plain',
    });

    expect(captureMock).not.toHaveBeenCalled();
    expect(result.screenshot).toBeNull();
    expect(result.screenshotDegraded).toBe(false);
    expect(result.surfaceProfile.renderTarget).toBe('plain');

    // Surface blocks should not contain image
    expect(result.surfaceResponse.blocks.some((b) => b.kind === 'image')).toBe(false);
    expect(result.surfaceResponse.blocks.some((b) => b.kind === 'text')).toBe(true);

    // Rendered text contains projected actions
    expect(result.renderedResponse.text).toContain('Open Interactive Studio: http://127.0.0.1:4040/session/session-omnichannel-test/share/zvsh_test_token_123');
    expect(result.renderedResponse.text).toContain('Next Variant: callback:/studio variant next session-omnichannel-test');
  });

  it('applies fail-soft degradation when screenshot capture times out or fails', async () => {
    const sessionServiceMock = asPartial<CanvasSessionService>({
      getOrCreate: jest.fn().mockResolvedValue(mockSession),
    });
    const shareLinkServiceMock = asPartial<CanvasShareLinkService>({
      createShareLink: jest.fn().mockResolvedValue(mockShareLink),
    });
    const captureMock = jest.fn().mockRejectedValue(new Error('Playwright renderer crashed or timed out'));
    const screenshotServiceMock = asPartial<CanvasScreenshotService>({
      capture: captureMock,
    });
    const appendTraceMock = jest.fn();
    const traceServiceMock = asPartial<GlassBoxTraceService>({
      append: appendTraceMock,
    });

    const bridge = new ChannelStudioBridgeService({
      sessionService: sessionServiceMock,
      shareLinkService: shareLinkServiceMock,
      screenshotService: screenshotServiceMock,
      traceService: traceServiceMock,
    });

    const result = await bridge.dispatchStudioPreview({
      sessionId: testSessionId,
      channel: 'telegram',
      screenshotTimeoutMs: 100,
    });

    expect(result.screenshotDegraded).toBe(true);
    expect(result.screenshot).toBeNull();
    expect(result.shareLink.shareableUrl).toBe(mockShareLink.shareableUrl);
    expect(result.surfaceResponse.blocks.some((b) => b.kind === 'image')).toBe(false);
    expect(result.surfaceResponse.blocks.some((b) => b.kind === 'text')).toBe(true);

    expect(appendTraceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Studio Screenshot Degradation (Fail-Soft)',
        status: 'warning',
      }),
    );
  });

  it('throws descriptive error if session is not found or has no attempts', async () => {
    const sessionServiceMock = asPartial<CanvasSessionService>({
      getOrCreate: jest.fn().mockResolvedValue(null),
    });

    const bridge = new ChannelStudioBridgeService({
      sessionService: sessionServiceMock,
    });

    await expect(
      bridge.dispatchStudioPreview({ sessionId: 'nonexistent-session' }),
    ).rejects.toThrow('Cannot dispatch studio preview: canvas session "nonexistent-session" not found.');
  });

  it('accurately configures 2026 hardware chassis viewports (Galaxy S26 Ultra, Xiaomi 15 Pro, Desktop)', async () => {
    const sessionServiceMock = asPartial<CanvasSessionService>({
      getOrCreate: jest.fn().mockResolvedValue(mockSession),
    });
    const shareLinkServiceMock = asPartial<CanvasShareLinkService>({
      createShareLink: jest.fn().mockResolvedValue(mockShareLink),
    });
    const captureMock = jest.fn().mockResolvedValue(mockScreenshotResult);
    const screenshotServiceMock = asPartial<CanvasScreenshotService>({
      capture: captureMock,
    });

    const bridge = new ChannelStudioBridgeService({
      sessionService: sessionServiceMock,
      shareLinkService: shareLinkServiceMock,
      screenshotService: screenshotServiceMock,
    });

    await bridge.dispatchStudioPreview({
      sessionId: testSessionId,
      channel: 'discord',
      device: 'galaxy-s26-ultra',
    });

    expect(captureMock).toHaveBeenCalledWith(
      expect.objectContaining({
        viewport: expect.objectContaining({ name: 'galaxy-s26-ultra', width: 412, height: 915 }),
      }),
    );

    await bridge.dispatchStudioPreview({
      sessionId: testSessionId,
      channel: 'discord',
      device: 'xiaomi-15-pro',
    });

    expect(captureMock).toHaveBeenCalledWith(
      expect.objectContaining({
        viewport: expect.objectContaining({ name: 'xiaomi-15-pro', width: 393, height: 852 }),
      }),
    );

    await bridge.dispatchStudioPreview({
      sessionId: testSessionId,
      channel: 'discord',
      device: 'desktop',
    });

    expect(captureMock).toHaveBeenCalledWith(
      expect.objectContaining({
        viewport: expect.objectContaining({ name: 'desktop', width: 1280, height: 800 }),
      }),
    );
  });
});

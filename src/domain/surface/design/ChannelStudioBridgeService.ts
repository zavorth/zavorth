import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type { CanvasSessionSnapshot, CanvasAttemptSnapshot } from '../../../contracts/runtime/ExecutionEngineContract.js';
import type { CanvasShareLink } from '../../../contracts/design/CanvasShareLinkContract.js';
import type { CapturedScreenshotResult, ViewportConfig } from './CanvasScreenshotService.js';
import { CanvasScreenshotService } from './CanvasScreenshotService.js';
import { CanvasShareLinkService, getDefaultCanvasShareLinkService } from './CanvasShareLinkService.js';
import { CanvasSessionService } from '../../sessions/application/CanvasSessionService.js';
import { getRuntimeEngineApiState } from '../../gateway/application/RuntimeEngineApiStateService.js';
import { GlassBoxTraceService } from '../../observability/application/GlassBoxTraceService.js';
import {
  resolveSurfaceProfileForChannel,
  isSurfaceAffordanceEnabled,
} from '../application/surface-affordance/SurfaceProfiles.js';
import type { SurfaceProfile } from '../../../contracts/surface/SurfaceAffordanceContract.js';
import {
  createSurfaceResponse,
  type SurfaceBlock,
  type SurfaceResponse,
  type SurfaceResponseAction,
  type SurfaceRenderedResponse,
} from '../../../contracts/surface/SurfaceResponseContract.js';
import { renderSurfaceResponseForTarget } from '../application/surface-response/SurfaceResponseRenderers.js';

export interface StudioPreviewDispatchRequest {
  readonly sessionId: string;
  readonly attemptId?: string;
  readonly variantId?: string;
  readonly channel?: string;
  readonly device?: 'iphone-17-pro' | 'galaxy-s26-ultra' | 'xiaomi-15-pro' | 'desktop';
  readonly ttlMinutes?: number;
  readonly requestedBy?: string;
  readonly screenshotTimeoutMs?: number;
}

export interface StudioPreviewDispatchResult {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly shareLink: CanvasShareLink;
  readonly surfaceProfile: SurfaceProfile;
  readonly surfaceResponse: SurfaceResponse;
  readonly renderedResponse: SurfaceRenderedResponse<unknown>;
  readonly screenshot: CapturedScreenshotResult | null;
  readonly screenshotDegraded: boolean;
  readonly formattedSummary: string;
}

export interface ChannelStudioBridgeServiceOptions {
  readonly sessionService?: CanvasSessionService;
  readonly shareLinkService?: CanvasShareLinkService;
  readonly screenshotService?: CanvasScreenshotService;
  readonly traceService?: GlassBoxTraceService;
}

const DEVICE_VIEWPORTS: Record<string, ViewportConfig> = {
  'iphone-17-pro': { width: 393, height: 852, name: 'iphone-17-pro' },
  'galaxy-s26-ultra': { width: 412, height: 915, name: 'galaxy-s26-ultra' },
  'xiaomi-15-pro': { width: 393, height: 852, name: 'xiaomi-15-pro' },
  desktop: { width: 1280, height: 800, name: 'desktop' },
};

const DEFAULT_SCREENSHOT_TIMEOUT_MS = 5000;

export class ChannelStudioBridgeService {
  private readonly sessionService: CanvasSessionService;
  private readonly shareLinkService: CanvasShareLinkService;
  private readonly screenshotService: CanvasScreenshotService;
  private readonly traceService: GlassBoxTraceService;

  public constructor(options: ChannelStudioBridgeServiceOptions = {}) {
    const apiState = getRuntimeEngineApiState();
    this.sessionService = options.sessionService || apiState.canvasSessions;
    this.shareLinkService = options.shareLinkService || getDefaultCanvasShareLinkService();
    this.screenshotService = options.screenshotService || new CanvasScreenshotService({ sessionService: this.sessionService });
    this.traceService = options.traceService || apiState.trace;
  }

  public async dispatchStudioPreview(
    request: StudioPreviewDispatchRequest,
  ): Promise<StudioPreviewDispatchResult> {
    const session = await this.sessionService.getOrCreate(request.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Cannot dispatch studio preview: canvas session "${request.sessionId}" not found.`);
    }

    const attempt: CanvasAttemptSnapshot =
      session.attempts.find((a) => a.id === (request.attemptId || session.activeAttemptId)) ||
      session.attempts[session.attempts.length - 1]!;

    const ttlMinutes = request.ttlMinutes && request.ttlMinutes > 0 ? request.ttlMinutes : 30;
    const shareLink = await this.shareLinkService.createShareLink({
      sessionId: session.sessionId,
      attemptId: attempt.id,
      variantId: request.variantId,
      permission: 'view',
      ttlMs: ttlMinutes * 60 * 1000,
      createdBy: request.requestedBy || 'channel-user',
    });

    const channelIdentifier = request.channel?.trim().toLowerCase() || 'plain';
    const surfaceProfile = resolveSurfaceProfileForChannel(channelIdentifier);

    const deviceKey = request.device || 'iphone-17-pro';
    const viewport = DEVICE_VIEWPORTS[deviceKey] || DEVICE_VIEWPORTS['desktop']!;

    let screenshotResult: CapturedScreenshotResult | null = null;
    let screenshotDegraded = false;

    const attachmentSupported = isSurfaceAffordanceEnabled(surfaceProfile, 'attachment');
    if (attachmentSupported) {
      const timeoutMs = request.screenshotTimeoutMs ?? DEFAULT_SCREENSHOT_TIMEOUT_MS;
      try {
        screenshotResult = await Promise.race([
          this.screenshotService.capture({
            sessionId: session.sessionId,
            attemptId: attempt.id,
            viewport,
          }),
          new Promise<null>((_, reject) => {
            const timer = setTimeout(() => {
              reject(new Error(`Screenshot timeout exceeded (${timeoutMs}ms limit).`));
            }, timeoutMs);
            if (timer.unref) timer.unref();
          }),
        ]);
      } catch (err: unknown) {
        screenshotDegraded = true;
        const reason = err instanceof Error ? err.message : String(err);
        logger.warn('[ChannelStudioBridgeService] Screenshot capture failed or timed out, gracefully degrading to link-only', {
          sessionId: session.sessionId,
          attemptId: attempt.id,
          reason,
        });

        this.traceService.append({
          kind: 'canvas',
          title: 'Studio Screenshot Degradation (Fail-Soft)',
          detail: `Screenshot failed for channel "${channelIdentifier}" (${reason}). Degraded to link-only delivery.`,
          engineId: session.engineId || 'shield',
          status: 'warning',
          metadata: {
            sessionId: session.sessionId,
            attemptId: attempt.id,
            channel: channelIdentifier,
            reason,
          },
        });
      }
    } else {
      screenshotDegraded = false;
    }

    const blocks: SurfaceBlock[] = [];
    if (screenshotResult) {
      blocks.push({
        kind: 'image',
        url: `data:${screenshotResult.mimeType};base64,${screenshotResult.base64Data}`,
        alt: `Zavorth Studio Preview (${viewport.name})`,
        title: `Zavorth Studio — ${attempt.summary || 'Interactive Prototype'}`,
      });
    }

    const summaryText = [
      `### Zavorth Studio — ${attempt.summary || 'Interactive Prototype'}`,
      `- **Interactive URL**: [${shareLink.shareableUrl}](${shareLink.shareableUrl})`,
      `- **Device Simulation**: \`${viewport.name}\` (${viewport.width}x${viewport.height})`,
      `- **TTL Expiration**: ${shareLink.expiresAt} (${ttlMinutes} min)`,
      `- **Permission Tier**: \`${shareLink.permission}\` (Egress guard active)`,
    ].join('\n');

    blocks.push({
      kind: 'text',
      text: summaryText,
    });

    const actions: SurfaceResponseAction[] = [
      {
        id: 'studio_open_url',
        label: 'Open Interactive Studio',
        kind: 'url',
        href: shareLink.shareableUrl,
        style: 'primary',
      },
      {
        id: 'studio_next_variant',
        label: 'Next Variant',
        kind: 'callback',
        callbackData: `/studio variant next ${session.sessionId}`,
        style: 'secondary',
      },
      {
        id: 'studio_theme_toggle',
        label: 'Toggle Theme',
        kind: 'callback',
        callbackData: `/studio theme toggle ${session.sessionId}`,
        style: 'secondary',
      },
    ];

    const surfaceResponse = createSurfaceResponse({
      id: `resp-studio-${Date.now()}`,
      intent: 'status',
      title: `Zavorth Studio: ${attempt.summary || 'Prototype'}`,
      summary: `Prototype preview dispatch for channel ${channelIdentifier}`,
      blocks,
      actions,
    });

    const renderedResponse = renderSurfaceResponseForTarget(
      surfaceProfile.renderTarget,
      surfaceResponse,
    );

    return {
      sessionId: session.sessionId,
      attemptId: attempt.id,
      shareLink,
      surfaceProfile,
      surfaceResponse,
      renderedResponse,
      screenshot: screenshotResult,
      screenshotDegraded,
      formattedSummary: summaryText,
    };
  }
}

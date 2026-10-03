import crypto from 'node:crypto';
import type {
  CanvasAttemptSnapshot,
  CanvasSessionSnapshot,
} from '../../contracts/runtime/ExecutionEngineContract.js';
import type {
  ZavorthVisionArtifactRef,
  ZavorthVisionObservation,
  ZavorthVisionPolicyDecision,
} from '../../contracts/ZavorthVisionControlPlaneContract.js';
import { ZavorthVisionControlPlaneService } from '../ZavorthVisionControlPlaneService.js';
import { CanvasPreviewServer } from '../CanvasPreviewServer.js';
import { CanvasSessionService } from '../CanvasSessionService.js';
import { getRuntimeEngineApiState } from '../RuntimeEngineApiStateService.js';
import { logger } from '../../logger.js';

export interface ViewportConfig {
  readonly width: number;
  readonly height: number;
  readonly name?: string;
}

export interface CaptureScreenshotOptions {
  readonly sessionId: string;
  readonly attemptId?: string;
  readonly viewport?: ViewportConfig;
  readonly deviceScaleFactor?: number;
}

export interface CapturedScreenshotResult {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly viewport: ViewportConfig;
  readonly base64Data: string;
  readonly mimeType: string;
  readonly artifactRef: ZavorthVisionArtifactRef;
  readonly policyDecision: ZavorthVisionPolicyDecision;
  readonly observations: readonly ZavorthVisionObservation[];
  readonly promptInjectionDetected: boolean;
  readonly capturedAt: string;
}

export interface CanvasScreenshotServiceOptions {
  readonly previewServer?: CanvasPreviewServer;
  readonly sessionService?: CanvasSessionService;
  readonly visionControlPlane?: ZavorthVisionControlPlaneService;
}

const DEFAULT_VIEWPORT: ViewportConfig = {
  width: 1280,
  height: 800,
  name: 'desktop',
};

export class CanvasScreenshotService {
  private readonly previewServer: CanvasPreviewServer;
  private readonly sessionService: CanvasSessionService;
  private readonly visionControlPlane: ZavorthVisionControlPlaneService;

  public constructor(options?: CanvasScreenshotServiceOptions) {
    const apiState = getRuntimeEngineApiState();
    this.previewServer = options?.previewServer ?? apiState.canvasPreviewServer;
    this.sessionService = options?.sessionService ?? apiState.canvasSessions;
    this.visionControlPlane = options?.visionControlPlane ?? new ZavorthVisionControlPlaneService();
  }

  public async capture(options: CaptureScreenshotOptions): Promise<CapturedScreenshotResult> {
    const session = await this.sessionService.getOrCreate(options.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Canvas session "${options.sessionId}" has no attempts to capture.`);
    }

    const attempt: CanvasAttemptSnapshot =
      session.attempts.find((a) => a.id === (options.attemptId || session.activeAttemptId)) ||
      session.attempts[session.attempts.length - 1]!;

    const viewport = options.viewport ?? DEFAULT_VIEWPORT;
    const capturedAt = new Date().toISOString();

    const htmlFile =
      attempt.files.find((f) => /(^|\/)index\.html?$/i.test(f.path)) || attempt.files[0];
    const htmlContent = htmlFile?.content || '<html><body>Empty Canvas</body></html>';

    const screenshotData = this.renderSimulatedScreenshotBuffer(htmlContent, viewport);
    const mimeType = 'image/png';
    const base64Data = screenshotData.toString('base64');

    const visionSnapshot = this.visionControlPlane.buildSnapshot({
      action: 'vision.inspect',
      targetKind: 'browser',
      sourceSurface: 'studio-canvas',
      artifactPath: `canvas_${session.sessionId}_${attempt.id}.png`,
      artifactMime: mimeType,
      observationText: `Studio canvas attempt ${attempt.id} viewport ${viewport.width}x${viewport.height}`,
      ocrText: htmlContent.slice(0, 4000),
    });

    const isPromptInjection = visionSnapshot.safety.promptInjectionQuarantined;
    const policyDecision: ZavorthVisionPolicyDecision = isPromptInjection
      ? 'deny'
      : (visionSnapshot.redaction.applied ? 'allow_with_redaction' : 'allow_readonly');

    const artifactRef: ZavorthVisionArtifactRef = {
      id: visionSnapshot.artifacts[0]?.id || `vision-art-${crypto.randomUUID().slice(0, 12)}`,
      kind: 'browser',
      mime: mimeType,
      displayName: `canvas-${attempt.id}-${viewport.name || 'desktop'}.png`,
      hash: crypto.createHash('sha256').update(base64Data).digest('hex'),
      rawContentStored: false,
      redactedBeforeProvider: true,
      retentionTtlMs: 15 * 60 * 1000,
    };

    return {
      sessionId: session.sessionId,
      attemptId: attempt.id,
      viewport,
      base64Data,
      mimeType,
      artifactRef,
      policyDecision,
      observations: visionSnapshot.observations,
      promptInjectionDetected: isPromptInjection,
      capturedAt,
    };
  }

  private renderSimulatedScreenshotBuffer(html: string, viewport: ViewportConfig): Buffer {
    const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]); // PNG 8-byte magic
    const descriptor = Buffer.from(
      `ZAVORTH_CANVAS_VIEWPORT_${viewport.width}x${viewport.height}_LEN_${html.length}`,
      'utf8',
    );
    const payload = Buffer.concat([header, descriptor]);
    return payload;
  }
}

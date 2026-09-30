/**
 * Universal Vision & Video Distiller Engine Port.
 * Defines the contract for distilling visual images and temporal video media
 * into structured semantic scene narratives and transcripts for language models.
 */

export interface ImageDistillationRequest {
  readonly data: string | Buffer; // Base64 encoded payload, raw Buffer, or accessible file path
  readonly mimeType: string;
  readonly promptHint?: string;
  readonly maxTokens?: number;
}

export interface VideoDistillationRequest {
  readonly videoPathOrUrl: string;
  readonly mimeType?: string;
  readonly maxFrames?: number;
  readonly frameIntervalSeconds?: number;
  readonly detectSceneChanges?: boolean;
  readonly promptHint?: string;
  readonly extractAudio?: boolean;
}

export interface VisualKeyframeScene {
  readonly timestampSeconds: number;
  readonly description: string;
  readonly frameIndex: number;
  readonly frameFilePath?: string;
  readonly ocrText?: string;
}

export interface MediaDistillationResult {
  readonly kind: 'image' | 'video';
  readonly description: string;
  readonly source: string;
  readonly cached: boolean;
  readonly metadata: {
    readonly mimeType: string;
    readonly durationSeconds?: number;
    readonly frameCount?: number;
    readonly audioTranscript?: string;
    readonly keyframes?: readonly VisualKeyframeScene[];
  };
}

export interface ExtractedVideoFrame {
  readonly timestampSeconds: number;
  readonly frameBase64?: string;
  readonly frameFilePath?: string;
}

export interface VideoTimelineProbeResult {
  readonly videoPathOrUrl: string;
  readonly durationSeconds?: number;
  readonly audioTranscript?: string;
  readonly sceneChangeTimestamps: readonly number[];
}

export interface KeyframeInspectionResult {
  readonly timestampSeconds: number;
  readonly description: string;
  readonly frameFilePath?: string;
  readonly ocrText?: string;
}

export interface IVisionModelAdapter {
  readonly id: string;
  isAvailable(): boolean;
  describeImage(image: string | Buffer, mimeType: string, promptHint?: string): Promise<string>;
}

export interface IVideoFrameExtractor {
  extractFrames(
    videoPath: string,
    options?: { maxFrames?: number; intervalSeconds?: number; detectSceneChanges?: boolean },
  ): Promise<ExtractedVideoFrame[]>;
  extractFrameAtTimestamp?(
    videoPath: string,
    timestampSeconds: number,
  ): Promise<ExtractedVideoFrame | null>;
}

export interface IVideoAudioTranscriber {
  transcribeAudioFromVideo(videoPath: string): Promise<string>;
}

export interface IVisionDistillerEngine {
  distillImage(request: ImageDistillationRequest): Promise<MediaDistillationResult>;
  distillVideo(request: VideoDistillationRequest): Promise<MediaDistillationResult>;
  probeVideoTimeline?(videoPathOrUrl: string): Promise<VideoTimelineProbeResult>;
  inspectKeyframeAt?(
    videoPathOrUrl: string,
    timestampSeconds: number,
    question?: string,
    options?: { cleanupAfterInspection?: boolean },
  ): Promise<KeyframeInspectionResult>;
  clearCache?(): void;
}


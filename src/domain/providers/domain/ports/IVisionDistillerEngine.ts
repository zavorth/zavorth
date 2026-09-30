/**
 * Universal Vision & Video Distiller Engine Port.
 * Defines the contract for distilling visual images and temporal video media
 * into structured semantic scene narratives and transcripts for language models.
 */

export interface ImageDistillationRequest {
  readonly data: string; // Base64 encoded payload or accessible file path
  readonly mimeType: string;
  readonly promptHint?: string;
  readonly maxTokens?: number;
}

export interface VideoDistillationRequest {
  readonly videoPathOrUrl: string;
  readonly mimeType?: string;
  readonly maxFrames?: number;
  readonly frameIntervalSeconds?: number;
  readonly promptHint?: string;
  readonly extractAudio?: boolean;
}

export interface VisualKeyframeScene {
  readonly timestampSeconds: number;
  readonly description: string;
  readonly frameIndex: number;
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

export interface IVisionModelAdapter {
  readonly id: string;
  isAvailable(): boolean;
  describeImage(imageBase64: string, mimeType: string, promptHint?: string): Promise<string>;
}

export interface IVideoFrameExtractor {
  extractFrames(
    videoPath: string,
    options?: { maxFrames?: number; intervalSeconds?: number },
  ): Promise<Array<{ timestampSeconds: number; frameBase64: string }>>;
}

export interface IVideoAudioTranscriber {
  transcribeAudioFromVideo(videoPath: string): Promise<string>;
}

export interface IVisionDistillerEngine {
  distillImage(request: ImageDistillationRequest): Promise<MediaDistillationResult>;
  distillVideo(request: VideoDistillationRequest): Promise<MediaDistillationResult>;
  clearCache?(): void;
}

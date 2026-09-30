import { createHash } from 'node:crypto';
import { logger } from '../../../../logger.js';
import type {
  ImageDistillationRequest,
  IVideoAudioTranscriber,
  IVideoFrameExtractor,
  IVisionDistillerEngine,
  IVisionModelAdapter,
  MediaDistillationResult,
  VideoDistillationRequest,
  VisualKeyframeScene,
} from '../ports/IVisionDistillerEngine.js';

interface CacheEntry {
  readonly result: MediaDistillationResult;
  readonly expiresAt: number;
}

export interface UniversalVisionDistillerOptions {
  visionAdapter?: IVisionModelAdapter;
  frameExtractor?: IVideoFrameExtractor;
  audioTranscriber?: IVideoAudioTranscriber;
  cacheMaxEntries?: number;
  cacheTtlMs?: number;
}

/**
 * Universal Vision & Video Distiller Engine.
 * Converts visual images and rich videos into structured, high-fidelity perceptual narratives
 * and transcripts, empowering text-only models to comprehend multimodal media.
 */
export class UniversalVisionDistillerEngine implements IVisionDistillerEngine {
  private readonly visionAdapter: IVisionModelAdapter | null;
  private readonly frameExtractor: IVideoFrameExtractor | null;
  private readonly audioTranscriber: IVideoAudioTranscriber | null;
  private readonly cacheMaxEntries: number;
  private readonly cacheTtlMs: number;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(options: UniversalVisionDistillerOptions = {}) {
    this.visionAdapter = options.visionAdapter || null;
    this.frameExtractor = options.frameExtractor || null;
    this.audioTranscriber = options.audioTranscriber || null;
    this.cacheMaxEntries = options.cacheMaxEntries ?? 200;
    this.cacheTtlMs = options.cacheTtlMs ?? 3_600_000; // 1 hour default TTL
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public async distillImage(request: ImageDistillationRequest): Promise<MediaDistillationResult> {
    const cacheKey = this.computeHash(`image:${request.mimeType}:${request.data.slice(0, 1024)}:${request.promptHint || ''}`);
    const cached = this.getFromCache(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    const estimatedKb = Math.round((request.data.length * 0.75) / 1024);
    let description: string;
    let source = 'structural_descriptor';

    if (this.visionAdapter?.isAvailable()) {
      try {
        const prompt = request.promptHint
          ? `Analyze this image in detail. User context: "${request.promptHint}". Describe the layout, visible text (OCR), UI components, diagram structure, and primary subjects concisely.`
          : 'Analyze this image in detail. Describe layout, visible text (OCR), primary objects, UI elements, data tables, and diagrams concisely.';
        description = await this.visionAdapter.describeImage(request.data, request.mimeType, prompt);
        source = `vision_adapter:${this.visionAdapter.id}`;
      } catch (adapterError: unknown) {
        logger.warn('[VisionDistiller] Vision adapter call failed, falling back to structural descriptor', adapterError);
        description = this.buildFallbackImageDescription(request.mimeType, estimatedKb, cacheKey);
      }
    } else {
      description = this.buildFallbackImageDescription(request.mimeType, estimatedKb, cacheKey);
    }

    const result: MediaDistillationResult = {
      kind: 'image',
      description,
      source,
      cached: false,
      metadata: {
        mimeType: request.mimeType,
      },
    };

    this.saveToCache(cacheKey, result);
    return result;
  }

  public async distillVideo(request: VideoDistillationRequest): Promise<MediaDistillationResult> {
    const cacheKey = this.computeHash(`video:${request.videoPathOrUrl}:${request.maxFrames || 5}:${request.promptHint || ''}`);
    const cached = this.getFromCache(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    let audioTranscript: string | undefined;
    const warnings: string[] = [];

    // 1. Audio transcription extraction
    if (request.extractAudio !== false && this.audioTranscriber) {
      try {
        audioTranscript = await this.audioTranscriber.transcribeAudioFromVideo(request.videoPathOrUrl);
      } catch (audioErr: unknown) {
        logger.warn('[VisionDistiller] Audio transcription from video failed', audioErr);
        warnings.push('Audio track transcription was unavailable or silent.');
      }
    }

    // 2. Visual keyframe extraction and scene breakdown
    const keyframes: VisualKeyframeScene[] = [];
    if (this.frameExtractor) {
      try {
        const rawFrames = await this.frameExtractor.extractFrames(request.videoPathOrUrl, {
          maxFrames: request.maxFrames ?? 5,
          intervalSeconds: request.frameIntervalSeconds ?? 5,
        });

        for (let i = 0; i < rawFrames.length; i++) {
          const frame = rawFrames[i];
          let sceneDesc = `Keyframe at ${this.formatTimestamp(frame.timestampSeconds)}`;
          if (this.visionAdapter?.isAvailable()) {
            try {
              const framePrompt = `Describe what is occurring in this video frame at timestamp ${this.formatTimestamp(frame.timestampSeconds)}. Identify visible actions, text, or scene shifts.`;
              sceneDesc = await this.visionAdapter.describeImage(frame.frameBase64, 'image/jpeg', framePrompt);
            } catch (frameErr: unknown) {
              logger.warn(`[VisionDistiller] Keyframe ${i + 1} analysis failed`, frameErr);
            }
          }
          keyframes.push({
            frameIndex: i + 1,
            timestampSeconds: frame.timestampSeconds,
            description: sceneDesc,
          });
        }
      } catch (frameErr: unknown) {
        logger.warn('[VisionDistiller] Frame extraction failed', frameErr);
        warnings.push('Keyframe visual extraction could not complete for this media format.');
      }
    }

    // 3. Synthesize unified scene narrative
    const description = this.formatVideoNarrative({
      videoSource: request.videoPathOrUrl,
      audioTranscript,
      keyframes,
      warnings,
      promptHint: request.promptHint,
    });

    const result: MediaDistillationResult = {
      kind: 'video',
      description,
      source: 'universal_video_distiller',
      cached: false,
      metadata: {
        mimeType: request.mimeType || 'video/mp4',
        frameCount: keyframes.length,
        audioTranscript,
        keyframes,
      },
    };

    this.saveToCache(cacheKey, result);
    return result;
  }

  private buildFallbackImageDescription(mimeType: string, sizeKb: number, hash: string): string {
    return [
      `[Visual Image Descriptor: ${mimeType}, size: ~${sizeKb} KB, fingerprint: ${hash.slice(0, 10)}]`,
      '(Image attached; no multimodal vision engine configured for deep OCR/scene distillation).',
    ].join('\n');
  }

  private formatVideoNarrative(params: {
    videoSource: string;
    audioTranscript?: string;
    keyframes: VisualKeyframeScene[];
    warnings: string[];
    promptHint?: string;
  }): string {
    const lines: string[] = [
      `[Video Scene Narrative & Distillation: ${params.videoSource}]`,
    ];

    if (params.promptHint) {
      lines.push(`Focus Question: "${params.promptHint}"`);
    }

    if (params.audioTranscript && params.audioTranscript.trim().length > 0) {
      lines.push('', '--- Spoken Audio Transcript ---', params.audioTranscript.trim());
    } else {
      lines.push('', '--- Spoken Audio Transcript ---', '(No verbal dialog detected or audio track silent)');
    }

    if (params.keyframes.length > 0) {
      lines.push('', `--- Visual Scene Progression (${params.keyframes.length} keyframes) ---`);
      for (const kf of params.keyframes) {
        lines.push(`* [${this.formatTimestamp(kf.timestampSeconds)}] Keyframe ${kf.frameIndex}: ${kf.description}`);
      }
    } else {
      lines.push('', '--- Visual Scene Progression ---', '(No visual keyframes extracted)');
    }

    if (params.warnings.length > 0) {
      lines.push('', `Notice: ${params.warnings.join(' ')}`);
    }

    return lines.join('\n');
  }

  private formatTimestamp(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  private computeHash(content: string): string {
    return createHash('sha256').update(content).digest('hex');
  }

  private getFromCache(key: string): MediaDistillationResult | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.result;
  }

  private saveToCache(key: string, result: MediaDistillationResult): void {
    if (this.cache.size >= this.cacheMaxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      result,
      expiresAt: Date.now() + this.cacheTtlMs,
    });
  }
}

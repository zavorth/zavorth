import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../../logger.js';
import type {
  ImageDistillationRequest,
  IVideoAudioTranscriber,
  IVideoFrameExtractor,
  IVisionDistillerEngine,
  IVisionModelAdapter,
  KeyframeInspectionResult,
  MediaDistillationResult,
  VideoDistillationRequest,
  VideoTimelineProbeResult,
  VisualKeyframeScene,
} from '../../domain/ports/IVisionDistillerEngine.js';
import { DefaultVisionModelAdapter } from '../../infrastructure/adapters/media/DefaultVisionModelAdapter.js';
import { FfmpegVideoFrameExtractor } from '../../infrastructure/adapters/media/FfmpegVideoFrameExtractor.js';
import { LocalNativeVisionService } from './LocalNativeVisionService.js';

interface CacheEntry {
  readonly result: MediaDistillationResult;
  readonly expiresAt: number;
}

export interface UniversalVisionDistillerOptions {
  visionAdapter?: IVisionModelAdapter | null;
  frameExtractor?: IVideoFrameExtractor | null;
  audioTranscriber?: IVideoAudioTranscriber | null;
  cacheMaxEntries?: number;
  cacheTtlMs?: number;
}

/**
 * Universal Vision & Video Distiller Engine.
 * Converts visual images and rich videos into structured, high-fidelity perceptual narratives
 * and transcripts, empowering text-only models to comprehend multimodal media.
 * Supports active perception (timeline probing and targeted timestamp inspection).
 */
export class UniversalVisionDistillerEngine implements IVisionDistillerEngine {
  private readonly visionAdapter: IVisionModelAdapter | null;
  private readonly frameExtractor: IVideoFrameExtractor | null;
  private readonly audioTranscriber: IVideoAudioTranscriber | null;
  private readonly cacheMaxEntries: number;
  private readonly cacheTtlMs: number;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(options: UniversalVisionDistillerOptions = {}) {
    this.visionAdapter = options.visionAdapter !== undefined ? options.visionAdapter : new DefaultVisionModelAdapter();
    this.frameExtractor = options.frameExtractor !== undefined ? options.frameExtractor : new FfmpegVideoFrameExtractor();
    this.audioTranscriber = options.audioTranscriber || null;
    this.cacheMaxEntries = options.cacheMaxEntries ?? 200;
    this.cacheTtlMs = options.cacheTtlMs ?? 3_600_000; // 1 hour default TTL
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public async distillImage(request: ImageDistillationRequest): Promise<MediaDistillationResult> {
    const rawBuffer = Buffer.isBuffer(request.data)
      ? request.data
      : Buffer.from(request.data, 'utf-8');
    const fullPayloadHash = createHash('sha256').update(rawBuffer).digest('hex');
    const cacheKey = this.computeHash(`image:${request.mimeType}:${fullPayloadHash}:${request.promptHint || ''}`);

    const cached = this.getFromCache(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    const estimatedKb = Math.round((rawBuffer.length * 0.75) / 1024);
    let description: string;
    let source = 'structural_descriptor';

    if (this.visionAdapter && this.visionAdapter.isAvailable()) {
      try {
        const prompt = request.promptHint
          ? `Analyze this image in detail. User context: "${request.promptHint}". Describe the layout, visible text (OCR), UI components, diagram structure, and primary subjects concisely.`
          : 'Analyze this image in detail. Describe layout, visible text (OCR), primary objects, UI elements, data tables, and diagrams concisely.';
        description = await this.visionAdapter.describeImage(request.data, request.mimeType, prompt);
        source = `vision_adapter:${this.visionAdapter.id}`;
      } catch (adapterError: unknown) {
        logger.warn('[VisionDistiller] Vision adapter call failed, falling back to local native vision', adapterError);
        ({ description, source } = await this.perceiveLocally(request, estimatedKb, fullPayloadHash));
      }
    } else {
      ({ description, source } = await this.perceiveLocally(request, estimatedKb, fullPayloadHash));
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
    const fullSourceHash = createHash('sha256').update(request.videoPathOrUrl).digest('hex');
    const cacheKey = this.computeHash(`video:${fullSourceHash}:${request.maxFrames || 5}:${request.promptHint || ''}`);

    const cached = this.getFromCache(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    const sessionDirsToClean = new Set<string>();
    let audioTranscript: string | undefined;
    const warnings: string[] = [];

    try {
      // 1. Audio transcription extraction
      if (request.extractAudio !== false && this.audioTranscriber) {
        try {
          audioTranscript = await this.audioTranscriber.transcribeAudioFromVideo(request.videoPathOrUrl);
        } catch (audioErr: unknown) {
          logger.warn('[VisionDistiller] Audio transcription from video failed', audioErr);
          warnings.push('Audio track transcription was unavailable or silent.');
        }
      }

      // 2. Visual keyframe extraction with intelligent scene change detection
      const keyframes: VisualKeyframeScene[] = [];
      if (this.frameExtractor) {
        try {
          const rawFrames = await this.frameExtractor.extractFrames(request.videoPathOrUrl, {
            maxFrames: request.maxFrames ?? 6,
            intervalSeconds: request.frameIntervalSeconds ?? 5,
            detectSceneChanges: request.detectSceneChanges !== false,
          });

          for (let i = 0; i < rawFrames.length; i++) {
            const frame = rawFrames[i];
            if (frame.frameFilePath) {
              sessionDirsToClean.add(path.dirname(frame.frameFilePath));
            }
            let sceneDesc = `Keyframe at ${this.formatTimestamp(frame.timestampSeconds)}`;

            if (this.visionAdapter && this.visionAdapter.isAvailable()) {
              try {
                const frameData = frame.frameFilePath && fs.existsSync(frame.frameFilePath)
                  ? frame.frameFilePath
                  : frame.frameBase64 || '';
                if (frameData) {
                  const framePrompt = `Describe what is occurring in this video frame at timestamp ${this.formatTimestamp(frame.timestampSeconds)}. Identify visible actions, text, or scene shifts.`;
                  sceneDesc = await this.visionAdapter.describeImage(frameData, 'image/png', framePrompt);
                }
              } catch (frameErr: unknown) {
                logger.warn(`[VisionDistiller] Keyframe ${i + 1} analysis failed`, frameErr);
              }
            }

            keyframes.push({
              frameIndex: i + 1,
              timestampSeconds: frame.timestampSeconds,
              description: sceneDesc,
              frameFilePath: frame.frameFilePath,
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
    } finally {
      // Guaranteed cleanup: remove all temporary extracted frame artifacts from disk
      for (const dir of sessionDirsToClean) {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch (error) { logger.debug('Non-blocking cleanup suppression', error); }
      }
    }
  }

  /**
   * Active Perception: Probes a video timeline for speech and major scene transitions
   * without loading all keyframes into context at once.
   */
  public async probeVideoTimeline(videoPathOrUrl: string): Promise<VideoTimelineProbeResult> {
    let audioTranscript: string | undefined;
    if (this.audioTranscriber) {
      try {
        audioTranscript = await this.audioTranscriber.transcribeAudioFromVideo(videoPathOrUrl);
      } catch (error) { logger.debug('Ignored in probe', error); }
    }

    const sceneChangeTimestamps: number[] = [];
    if (this.frameExtractor) {
      try {
        const frames = await this.frameExtractor.extractFrames(videoPathOrUrl, {
          maxFrames: 12,
          detectSceneChanges: true,
        });
        for (const f of frames) {
          sceneChangeTimestamps.push(f.timestampSeconds);
        }
      } catch (error) { logger.debug('Ignored in probe', error); }
    }

    return {
      videoPathOrUrl,
      audioTranscript,
      sceneChangeTimestamps,
    };
  }

  /**
   * Active Perception: Inspects a specific keyframe at a precise timestamp.
   * Allows the LLM (as detective) to zoom in on a moment of interest.
   */
  public async inspectKeyframeAt(
    videoPathOrUrl: string,
    timestampSeconds: number,
    question?: string,
    options: { cleanupAfterInspection?: boolean } = {},
  ): Promise<KeyframeInspectionResult> {
    let frameFilePath: string | undefined;
    let probeDirToClean: string | undefined;

    try {
      if (this.frameExtractor?.extractFrameAtTimestamp) {
        const extracted = await this.frameExtractor.extractFrameAtTimestamp(videoPathOrUrl, timestampSeconds);
        if (extracted?.frameFilePath) {
          frameFilePath = extracted.frameFilePath;
          probeDirToClean = path.dirname(frameFilePath);
        }
      }

      let description = `Frame at ${this.formatTimestamp(timestampSeconds)}`;
      if (frameFilePath && this.visionAdapter?.isAvailable()) {
        try {
          const prompt = question
            ? `User question about frame at ${this.formatTimestamp(timestampSeconds)}: "${question}". Answer clearly based on visual evidence.`
            : `Describe visual contents and visible text at timestamp ${this.formatTimestamp(timestampSeconds)}.`;
          description = await this.visionAdapter.describeImage(frameFilePath, 'image/png', prompt);
        } catch (err: unknown) {
          logger.warn('[VisionDistiller] Keyframe targeted inspection failed', err);
        }
      }

      return {
        timestampSeconds,
        description,
        frameFilePath,
      };
    } finally {
      // Guaranteed cleanup of temporary probe directory and extracted frame
      if (options.cleanupAfterInspection !== false && probeDirToClean && fs.existsSync(probeDirToClean)) {
        try {
          fs.rmSync(probeDirToClean, { recursive: true, force: true });
        } catch (error) { logger.debug('Suppressed', error); }
      }
    }
  }

  private async perceiveLocally(
    request: ImageDistillationRequest,
    estimatedKb: number,
    fullPayloadHash: string,
  ): Promise<{ description: string; source: string }> {
    try {
      const localPerception = await LocalNativeVisionService.getInstance().perceiveImage(request);
      return {
        description: localPerception.structuredNarrative,
        source: `local_native_vision:${localPerception.engine}`,
      };
    } catch (localError: unknown) {
      // Last resort: a deterministic structural descriptor keeps the turn
      // usable instead of failing the whole media ingestion.
      logger.warn('[VisionDistiller] Local native vision failed, using structural descriptor', localError);
      return {
        description: this.buildFallbackImageDescription(request.mimeType, estimatedKb, fullPayloadHash),
        source: 'structural_descriptor',
      };
    }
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
    // Refresh LRU order: delete and re-insert so accessed keys stay fresh
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.result;
  }

  private saveToCache(key: string, result: MediaDistillationResult): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.cacheMaxEntries) {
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

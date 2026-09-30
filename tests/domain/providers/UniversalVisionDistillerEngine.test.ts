import { describe, it, expect, beforeEach } from '@jest/globals';
import { UniversalVisionDistillerEngine } from '../../../src/domain/providers/application/services/UniversalVisionDistillerEngine.js';
import type {
  IVisionModelAdapter,
  IVideoFrameExtractor,
  IVideoAudioTranscriber,
} from '../../../src/domain/providers/domain/ports/IVisionDistillerEngine.js';

describe('UniversalVisionDistillerEngine (Phase 4)', () => {
  let mockVisionAdapter: jest.Mocked<IVisionModelAdapter>;
  let mockFrameExtractor: jest.Mocked<IVideoFrameExtractor>;
  let mockAudioTranscriber: jest.Mocked<IVideoAudioTranscriber>;

  beforeEach(() => {
    mockVisionAdapter = {
      id: 'mock-vlm',
      isAvailable: jest.fn(() => true),
      describeImage: jest.fn(async (_data, _mime, promptHint) => {
        return `Detailed visual description: A dashboard with 3 graphs and an alert modal. User prompt: ${promptHint || 'none'}`;
      }),
    };

    mockFrameExtractor = {
      extractFrames: jest.fn(async () => [
        { timestampSeconds: 0, frameBase64: 'frame0base64' },
        { timestampSeconds: 5, frameBase64: 'frame5base64' },
      ]),
    };

    mockAudioTranscriber = {
      transcribeAudioFromVideo: jest.fn(async () => 'Welcome to the presentation on system architecture.'),
    };
  });

  describe('Image Distillation', () => {
    it('distills image using configured vision adapter', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
      });

      const result = await engine.distillImage({
        data: 'fake-base64-image-data',
        mimeType: 'image/png',
        promptHint: 'Explain this chart',
      });

      expect(result.kind).toBe('image');
      expect(result.source).toBe('vision_adapter:mock-vlm');
      expect(result.description).toContain('Detailed visual description: A dashboard');
      expect(result.cached).toBe(false);
      expect(mockVisionAdapter.describeImage).toHaveBeenCalledTimes(1);
    });

    it('returns cached distillation result on duplicate request', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
      });

      const first = await engine.distillImage({
        data: 'identical-image-bytes',
        mimeType: 'image/jpeg',
      });
      const second = await engine.distillImage({
        data: 'identical-image-bytes',
        mimeType: 'image/jpeg',
      });

      expect(first.cached).toBe(false);
      expect(second.cached).toBe(true);
      expect(second.description).toBe(first.description);
      expect(mockVisionAdapter.describeImage).toHaveBeenCalledTimes(1);
    });

    it('falls back to structural descriptor when vision adapter fails', async () => {
      mockVisionAdapter.describeImage.mockRejectedValueOnce(new Error('Rate limit exceeded on VLM'));

      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
      });

      const result = await engine.distillImage({
        data: 'test-image-data-payload',
        mimeType: 'image/webp',
      });

      expect(result.kind).toBe('image');
      expect(result.description).toContain('[Visual Image Descriptor: image/webp');
      expect(result.description).toContain('(Image attached; no multimodal vision engine configured');
    });

    it('provides graceful structural description when no vision adapter is available', async () => {
      const engine = new UniversalVisionDistillerEngine({});

      const result = await engine.distillImage({
        data: 'offline-image-payload',
        mimeType: 'image/png',
      });

      expect(result.kind).toBe('image');
      expect(result.source).toBe('structural_descriptor');
      expect(result.description).toContain('[Visual Image Descriptor: image/png');
    });
  });

  describe('Video Distillation', () => {
    it('synthesizes unified video scene narrative with speech transcript and keyframe breakdown', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
        audioTranscriber: mockAudioTranscriber,
      });

      const result = await engine.distillVideo({
        videoPathOrUrl: '/tmp/demo-video.mp4',
        mimeType: 'video/mp4',
        promptHint: 'What is shown in the video?',
      });

      expect(result.kind).toBe('video');
      expect(result.source).toBe('universal_video_distiller');
      expect(result.description).toContain('[Video Scene Narrative & Distillation: /tmp/demo-video.mp4]');
      expect(result.description).toContain('--- Spoken Audio Transcript ---');
      expect(result.description).toContain('Welcome to the presentation on system architecture.');
      expect(result.description).toContain('--- Visual Scene Progression (2 keyframes) ---');
      expect(result.description).toContain('[00:00] Keyframe 1:');
      expect(result.description).toContain('[00:05] Keyframe 2:');
      expect(mockFrameExtractor.extractFrames).toHaveBeenCalledTimes(1);
      expect(mockAudioTranscriber.transcribeAudioFromVideo).toHaveBeenCalledTimes(1);
    });

    it('gracefully degrades when audio or frame extraction is unavailable', async () => {
      const engine = new UniversalVisionDistillerEngine({});

      const result = await engine.distillVideo({
        videoPathOrUrl: 'https://example.com/clip.mp4',
        mimeType: 'video/mp4',
      });

      expect(result.kind).toBe('video');
      expect(result.description).toContain('[Video Scene Narrative & Distillation: https://example.com/clip.mp4]');
      expect(result.description).toContain('(No verbal dialog detected or audio track silent)');
      expect(result.description).toContain('(No visual keyframes extracted)');
    });
  });
});

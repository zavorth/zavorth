import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { UniversalVisionDistillerEngine } from '../../../src/domain/providers/application/services/UniversalVisionDistillerEngine.js';
import {
  LocalNativeVisionService,
  type LocalVisionPerceptionResult,
} from '../../../src/domain/providers/application/services/LocalNativeVisionService.js';
import type {
  IVisionModelAdapter,
  IVideoFrameExtractor,
  IVideoAudioTranscriber,
} from '../../../src/domain/providers/domain/ports/IVisionDistillerEngine.js';
import { ZavorthVideoDetectiveTool } from '../../../src/domain/ecosystem/tools/ZavorthVideoDetectiveTool.js';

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
      extractFrameAtTimestamp: jest.fn(async (_path, timestampSeconds) => ({
        timestampSeconds,
        frameFilePath: `/tmp/frames/target_${timestampSeconds}s.png`,
      })),
    };

    mockAudioTranscriber = {
      transcribeAudioFromVideo: jest.fn(async () => 'Welcome to the presentation on system architecture.'),
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Image Distillation & Cache Integrity', () => {
    it('distills image using configured vision adapter', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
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

    it('prevents cache collision on images sharing long identical prefixes (full SHA-256)', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
      });

      // Prefix of 3000 identical bytes, followed by different payloads
      const commonPrefix = 'A'.repeat(3000);
      const imageA = `${commonPrefix}_IMAGE_A_DIFFERENCE`;
      const imageB = `${commonPrefix}_IMAGE_B_DIFFERENCE`;

      mockVisionAdapter.describeImage
        .mockResolvedValueOnce('Description of Image A')
        .mockResolvedValueOnce('Description of Image B');

      const resA = await engine.distillImage({ data: imageA, mimeType: 'image/png' });
      const resB = await engine.distillImage({ data: imageB, mimeType: 'image/png' });

      expect(resA.cached).toBe(false);
      expect(resB.cached).toBe(false);
      expect(resA.description).toBe('Description of Image A');
      expect(resB.description).toBe('Description of Image B');
      expect(mockVisionAdapter.describeImage).toHaveBeenCalledTimes(2);
    });

    it('accepts raw Buffer payloads directly without string conversion', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
      });

      const rawBuffer = Buffer.from('binary-png-header-and-payload');
      const result = await engine.distillImage({
        data: rawBuffer,
        mimeType: 'image/png',
      });

      expect(result.kind).toBe('image');
      expect(result.cached).toBe(false);
      expect(mockVisionAdapter.describeImage).toHaveBeenCalledWith(rawBuffer, 'image/png', expect.any(String));
    });

    it('returns cached distillation result on duplicate request', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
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

    it('falls back to local native vision when the configured vision adapter fails', async () => {
      mockVisionAdapter.describeImage.mockRejectedValueOnce(new Error('Rate limit exceeded on VLM'));
      const nativePerception: LocalVisionPerceptionResult = {
        platform: 'linux',
        engine: 'test-native-engine',
        extractedText: 'dashboard',
        wordsCount: 1,
        uiElements: [],
        structuredNarrative: '[Visual Perception: test-native-engine]\n- OCR: dashboard',
        perceivedAt: '2026-01-01T00:00:00.000Z',
      };
      const perceiveSpy = jest
        .spyOn(LocalNativeVisionService.getInstance(), 'perceiveImage')
        .mockResolvedValueOnce(nativePerception);

      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
      });

      const result = await engine.distillImage({
        data: 'test-image-data-payload',
        mimeType: 'image/webp',
      });

      expect(result.kind).toBe('image');
      expect(result.source).toBe('local_native_vision:test-native-engine');
      expect(result.description).toContain('[Visual Perception: test-native-engine]');
      expect(perceiveSpy).toHaveBeenCalledTimes(1);
    });

    it('falls back to the structural descriptor when local native vision also fails', async () => {
      mockVisionAdapter.describeImage.mockRejectedValueOnce(new Error('Rate limit exceeded on VLM'));
      jest
        .spyOn(LocalNativeVisionService.getInstance(), 'perceiveImage')
        .mockRejectedValueOnce(new Error('native perception unavailable'));

      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
      });

      const result = await engine.distillImage({
        data: 'test-image-data-payload',
        mimeType: 'image/webp',
      });

      expect(result.kind).toBe('image');
      expect(result.source).toBe('structural_descriptor');
      expect(result.description).toContain('[Visual Image Descriptor: image/webp');
      expect(result.description).toContain('(Image attached; no multimodal vision engine configured');
    });

    it('evicts oldest entries when cache reaches capacity, but retains existing keys when updated', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
        cacheMaxEntries: 2,
      });

      mockVisionAdapter.describeImage
        .mockResolvedValueOnce('Desc 1')
        .mockResolvedValueOnce('Desc 2')
        .mockResolvedValueOnce('Desc 3');

      // 1. Fill cache to capacity (2 items)
      await engine.distillImage({ data: 'item-1', mimeType: 'image/png' });
      await engine.distillImage({ data: 'item-2', mimeType: 'image/png' });

      // 2. Read item-1 so it becomes most recently used
      const read1 = await engine.distillImage({ data: 'item-1', mimeType: 'image/png' });
      expect(read1.cached).toBe(true);

      // 3. Add item-3 -> should evict item-2 (oldest), keeping item-1
      await engine.distillImage({ data: 'item-3', mimeType: 'image/png' });

      // Item 1 should still be cached
      const check1 = await engine.distillImage({ data: 'item-1', mimeType: 'image/png' });
      expect(check1.cached).toBe(true);

      // Item 2 should have been evicted -> calls describeImage again
      mockVisionAdapter.describeImage.mockResolvedValueOnce('Desc 2 regenerated');
      const check2 = await engine.distillImage({ data: 'item-2', mimeType: 'image/png' });
      expect(check2.cached).toBe(false);
      expect(check2.description).toBe('Desc 2 regenerated');
    });

    it('expires cache entries when TTL elapses', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
        cacheTtlMs: 30,
      });

      mockVisionAdapter.describeImage
        .mockResolvedValueOnce('Desc initial')
        .mockResolvedValueOnce('Desc refreshed');

      const first = await engine.distillImage({ data: 'item-ttl', mimeType: 'image/png' });
      expect(first.cached).toBe(false);

      // Wait beyond TTL
      await new Promise((resolve) => setTimeout(resolve, 50));

      const expired = await engine.distillImage({ data: 'item-ttl', mimeType: 'image/png' });
      expect(expired.cached).toBe(false);
      expect(expired.description).toBe('Desc refreshed');
    });
  });

  describe('Video Distillation & Active Perception', () => {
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

    it('supports probeVideoTimeline for lightweight active perception overview', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
        audioTranscriber: mockAudioTranscriber,
      });

      const probe = await engine.probeVideoTimeline('/tmp/lecture.mp4');
      expect(probe.videoPathOrUrl).toBe('/tmp/lecture.mp4');
      expect(probe.audioTranscript).toBe('Welcome to the presentation on system architecture.');
      expect(probe.sceneChangeTimestamps).toEqual([0, 5]);
    });

    it('supports inspectKeyframeAt for targeted zoom-in on a specific second', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
        audioTranscriber: mockAudioTranscriber,
      });

      const inspected = await engine.inspectKeyframeAt('/tmp/lecture.mp4', 120, 'What error was logged?');
      expect(inspected.timestampSeconds).toBe(120);
      expect(inspected.frameFilePath).toBe('/tmp/frames/target_120s.png');
      expect(mockFrameExtractor.extractFrameAtTimestamp).toHaveBeenCalledWith('/tmp/lecture.mp4', 120);
      expect(mockVisionAdapter.describeImage).toHaveBeenCalledWith(
        '/tmp/frames/target_120s.png',
        'image/png',
        expect.stringContaining('What error was logged?'),
      );
    });

    it('executes ZavorthVideoDetectiveTool seamlessly', async () => {
      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
        audioTranscriber: mockAudioTranscriber,
      });
      const tool = new ZavorthVideoDetectiveTool(engine);

      const probeOutput = await tool.execute({
        action: 'probe_timeline',
        video_path: '/tmp/video.mp4',
      });
      expect(probeOutput).toContain('Video: /tmp/video.mp4');
      expect(probeOutput).toContain('Audio Transcript: Welcome to the presentation');
      expect(probeOutput).toContain('Key Scene Change Timestamps: 0s, 5s');

      const inspectOutput = await tool.execute({
        action: 'inspect_timestamp',
        video_path: '/tmp/video.mp4',
        timestamp_seconds: 42,
        question: 'Which file was opened?',
      });
      expect(inspectOutput).toContain('Inspection at timestamp: 42s');
    });

    it('resiliently handles silent videos or missing audio streams without failing distillation', async () => {
      mockAudioTranscriber.transcribeAudioFromVideo.mockRejectedValueOnce(
        new Error('ffmpeg: Output file does not contain any audio stream'),
      );

      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
        audioTranscriber: mockAudioTranscriber,
      });

      const result = await engine.distillVideo({
        videoPathOrUrl: '/tmp/silent-screencast.mp4',
        mimeType: 'video/mp4',
      });

      expect(result.kind).toBe('video');
      expect(result.description).toContain('(No verbal dialog detected or audio track silent)');
      expect(result.description).toContain('Audio track transcription was unavailable or silent.');
      expect(mockFrameExtractor.extractFrames).toHaveBeenCalledTimes(1);
    });

    it('guarantees cleanup of temporary probe frame directory after inspectKeyframeAt execution', async () => {
      const fs = await import('node:fs');
      const os = await import('node:os');
      const path = await import('node:path');

      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-probe-test-'));
      const testFramePath = path.join(tempDir, 'target_55s.png');
      fs.writeFileSync(testFramePath, 'sample-probe-image-data');

      mockFrameExtractor.extractFrameAtTimestamp.mockResolvedValueOnce({
        timestampSeconds: 55,
        frameFilePath: testFramePath,
      });

      const engine = new UniversalVisionDistillerEngine({
        visionAdapter: mockVisionAdapter,
        frameExtractor: mockFrameExtractor,
      });

      const inspected = await engine.inspectKeyframeAt('/tmp/screen.mp4', 55, 'Any errors?');
      expect(inspected.timestampSeconds).toBe(55);
      expect(inspected.description).toContain('Detailed visual description');
      // Verifies probe directory and frame file were automatically cleaned up from disk
      expect(fs.existsSync(testFramePath)).toBe(false);
      expect(fs.existsSync(tempDir)).toBe(false);
    });
  });
});

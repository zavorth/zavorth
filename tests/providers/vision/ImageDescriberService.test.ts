import {
  ImageDescriberService,
  VisionDescriberUnavailableError,
  VisionDescriptionError,
  isVisionDescriptionActive,
  setImageDescriberForTests,
} from '../../../src/domain/providers/infrastructure/vision/ImageDescriberService.js';
import type { ChatMessage, InlineData } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { type SelectionRequest, type SelectionResult } from '../../../src/domain/providers/infrastructure/selection/types.js';

const image: InlineData = { mimeType: 'image/png', data: 'aGVsbG8taW1hZ2U=' };
const otherImage: InlineData = { mimeType: 'image/jpeg', data: 'b3RoZXItaW1hZ2U=' };
const audio: InlineData = { mimeType: 'audio/mpeg', data: 'YXVkaW8=' };

function engineHit(modelId: string, providerId = 'openai'): (req: SelectionRequest) => SelectionResult {
  return () => ({
    task: 'vision',
    strategy: 'cheapest',
    source: 'engine',
    winner: {
      providerId,
      modelId,
      costInput: null,
      costOutput: null,
      freshnessDays: null,
      historyRate: null,
      tombstoned: false,
      capabilities: { attachment: true, reasoning: false, toolCall: false, tags: [] },
      apiKeyEnvs: [],
      score: 1,
    },
    ranked: [],
    explanation: [],
    warnings: [],
  });
}

function engineMiss(): (req: SelectionRequest) => SelectionResult {
  return () => ({
    task: 'vision',
    strategy: 'cheapest',
    source: 'none',
    winner: null,
    ranked: [],
    explanation: [],
    warnings: ['no eligible candidates'],
    error: { code: 'NO_CANDIDATES', message: 'no eligible candidates' },
  });
}

function makeService(overrides: Partial<ConstructorParameters<typeof ImageDescriberService>[0]> = {}) {
  return new ImageDescriberService({
    env: { ZAVORTH_VISION_PROVIDER: 'openai', ZAVORTH_VISION_MODEL: 'gpt-4o' },
    ...overrides,
  });
}

afterEach(() => {
  setImageDescriberForTests(null);
});

describe('ImageDescriberService', () => {
  describe('resolveTarget', () => {
    it('uses explicit provider env with explicit model', () => {
      const service = new ImageDescriberService({
        env: { ZAVORTH_VISION_PROVIDER: 'Gemini', ZAVORTH_VISION_MODEL: 'gemini-2.5-flash' },
      });
      expect(service.resolveTarget()).toEqual({
        providerId: 'gemini',
        modelId: 'gemini-2.5-flash',
      });
    });

    it('uses explicit provider env with the provider default vision model', () => {
      const service = new ImageDescriberService({
        env: { ZAVORTH_VISION_PROVIDER: 'openai' },
        selectVisionModel: engineHit('gpt-4o'),
      });
      expect(service.resolveTarget()).toEqual({
        providerId: 'openai',
        modelId: 'gpt-4o',
      });
    });

    it('throws unavailable when explicit provider has no default model', () => {
      const service = new ImageDescriberService({
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
        selectVisionModel: engineMiss(),
      });
      expect(() => service.resolveTarget()).toThrow(VisionDescriberUnavailableError);
    });

    it('uses the selection engine when no explicit model is set', () => {
      const service = new ImageDescriberService({
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
        selectVisionModel: engineHit('cheap-vision', 'custom-llm'),
      });
      expect(service.resolveTarget()).toEqual({
        providerId: 'custom-llm',
        modelId: 'cheap-vision',
      });
    });

    it('falls back to the best configured vision provider', () => {
      const service = new ImageDescriberService({
        env: {},
        findVisionProvider: () => ({ id: 'anthropic' }),
        selectVisionModel: engineHit('claude-cheap', 'anthropic'),
      });
      expect(service.resolveTarget()).toEqual({
        providerId: 'anthropic',
        modelId: 'claude-cheap',
      });
    });

    it('throws unavailable when no vision provider is configured', () => {
      const service = new ImageDescriberService({
        env: {},
        findVisionProvider: () => null,
        selectVisionModel: engineMiss(),
      });
      expect(() => service.resolveTarget()).toThrow(VisionDescriberUnavailableError);
      expect(() => service.resolveTarget()).toThrow(/ZAVORTH_VISION_PROVIDER/);
    });
  });

  describe('describeImage', () => {
    it('returns the trimmed description and caches by image content', async () => {
      const describeFn = jest.fn().mockResolvedValue('  A red square.  ');
      const service = makeService({ describeFn });

      await expect(service.describeImage(image)).resolves.toBe('A red square.');
      await expect(service.describeImage(image)).resolves.toBe('A red square.');
      expect(describeFn).toHaveBeenCalledTimes(1);
    });

    it('describes different images separately', async () => {
      const describeFn = jest
        .fn()
        .mockResolvedValueOnce('first')
        .mockResolvedValueOnce('second');
      const service = makeService({ describeFn });

      await service.describeImage(image);
      await service.describeImage(otherImage);
      expect(describeFn).toHaveBeenCalledTimes(2);
    });

    it('runs the describe call inside the vision-description async context', async () => {
      let activeDuringCall: boolean | undefined;
      const service = makeService({
        describeFn: async () => {
          activeDuringCall = isVisionDescriptionActive();
          return 'ok';
        },
      });
      await service.describeImage(image);
      expect(activeDuringCall).toBe(true);
      expect(isVisionDescriptionActive()).toBe(false);
    });

    it('wraps plain failures in VisionDescriptionError with the cause', async () => {
      const cause = new Error('network down');
      const service = makeService({ describeFn: jest.fn().mockRejectedValue(cause) });

      await expect(service.describeImage(image)).rejects.toBeInstanceOf(VisionDescriptionError);
      await expect(service.describeImage(image)).rejects.toMatchObject({ cause });
    });

    it('rejects empty descriptions', async () => {
      const service = makeService({ describeFn: jest.fn().mockResolvedValue('   ') });
      await expect(service.describeImage(image)).rejects.toBeInstanceOf(VisionDescriptionError);
    });

    it('propagates unavailable errors without wrapping', async () => {
      const service = makeService({
        env: {},
        findVisionProvider: () => null,
        describeFn: jest.fn(),
      });
      await expect(service.describeImage(image)).rejects.toBeInstanceOf(
        VisionDescriberUnavailableError,
      );
    });
  });

  describe('replaceImagesWithNotes', () => {
    it('returns the input unchanged when no images are present', async () => {
      const describeFn = jest.fn();
      const service = makeService({ describeFn });
      const messages: ChatMessage[] = [{ role: 'user', content: 'hello' }];

      const result = await service.replaceImagesWithNotes(messages);
      expect(result).toBe(messages);
      expect(describeFn).not.toHaveBeenCalled();
    });

    it('replaces image parts with a note and keeps audio parts', async () => {
      const describeFn = jest.fn().mockResolvedValue('A diagram of the system.');
      const service = makeService({ describeFn });
      const messages: ChatMessage[] = [
        { role: 'user', content: 'What is this?', inlineData: [image, audio] },
      ];

      const result = await service.replaceImagesWithNotes(messages);
      expect(result).toHaveLength(1);
      expect(result[0].inlineData).toEqual([audio]);
      expect(result[0].content).toContain('A diagram of the system.');
      expect(result[0].content).toContain('openai/gpt-4o');
      expect(result[0].content).toContain('What is this?');
      expect(result[0].content?.startsWith('[Image attached by the user.')).toBe(true);
    });

    it('keeps the original message when only non-image parts exist', async () => {
      const describeFn = jest.fn();
      const service = makeService({ describeFn });
      const messages: ChatMessage[] = [
        { role: 'user', content: 'listen', inlineData: [audio] },
      ];

      const result = await service.replaceImagesWithNotes(messages);
      expect(result).toBe(messages);
      expect(describeFn).not.toHaveBeenCalled();
    });

    it('drops inlineData entirely when a message contains only images', async () => {
      const service = makeService({ describeFn: jest.fn().mockResolvedValue('A cat.') });
      const messages: ChatMessage[] = [
        { role: 'user', content: null, inlineData: [image] },
      ];

      const result = await service.replaceImagesWithNotes(messages);
      expect(result[0].inlineData).toBeUndefined();
      expect(result[0].content).toContain('A cat.');
    });

    it('propagates describer failures to the caller', async () => {
      const service = makeService({
        describeFn: jest.fn().mockRejectedValue(new Error('quota exceeded')),
      });
      const messages: ChatMessage[] = [
        { role: 'user', content: 'look', inlineData: [image] },
      ];

      await expect(service.replaceImagesWithNotes(messages)).rejects.toBeInstanceOf(
        VisionDescriptionError,
      );
    });
  });
});

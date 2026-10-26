import { ZavorthUniversalAdapter } from '../../../src/domain/providers/infrastructure/adapters/ZavorthUniversalAdapter.js';
import { ProtocolRegistry } from '../../../src/domain/providers/infrastructure/protocols/ProtocolRegistry.js';
import type { AdapterConfig, ProtocolAdapter } from '../../../src/domain/providers/infrastructure/protocols/ProtocolAdapter.js';
import type { ModelCapabilities } from '../../../src/domain/providers/infrastructure/protocols/ModelCapabilities.js';
import {
  ImageDescriberService,
  setImageDescriberForTests,
} from '../../../src/domain/providers/infrastructure/vision/ImageDescriberService.js';
import { setLiveVisionDepsForTests } from '../../../src/domain/providers/infrastructure/catalog/ModelCapabilitiesSource.js';
import type { ChatMessage, LlmResponse, LlmStreamEvent } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

const CAPS_NO_VISION: ModelCapabilities = {
  vision: false,
  visionToolMessages: true,
  promptCaching: false,
  omitTemperature: false,
  reasoningVocabulary: null,
};

const CAPS_VISION: ModelCapabilities = {
  ...CAPS_NO_VISION,
  vision: true,
};

const image = { mimeType: 'image/png', data: 'aGVsbG8taW1hZ2U=' };

interface CaptureState {
  messages?: ChatMessage[];
}

const capture: CaptureState = {};
const describeFn = jest.fn();

class CaptureProtocolAdapter implements ProtocolAdapter {
  public readonly protocolId = 'vision_capture';

  async chat(
    _config: AdapterConfig,
    messages: ChatMessage[],
    _tools: Parameters<ProtocolAdapter['chat']>[2],
    _options: Parameters<ProtocolAdapter['chat']>[3],
  ): Promise<LlmResponse> {
    capture.messages = messages;
    return { content: 'ok', toolCalls: [], finishReason: 'stop' };
  }

  async *streamChat(
    _config: AdapterConfig,
    messages: ChatMessage[],
    _tools: Parameters<ProtocolAdapter['streamChat']>[2],
    _options: Parameters<ProtocolAdapter['streamChat']>[3],
  ): AsyncIterable<LlmStreamEvent> {
    capture.messages = messages;
    yield {
      type: 'done',
      done: true,
      response: { content: 'ok', toolCalls: [], finishReason: 'stop' },
    };
  }
}

function makeAdapter(
  overrides: Partial<AdapterConfig> = {},
): ZavorthUniversalAdapter {
  return new ZavorthUniversalAdapter({
    providerId: 'capture',
    protocol: 'vision_capture',
    baseUrl: 'http://localhost',
    apiKey: '',
    defaultModel: 'capture-model',
    modelCapabilities: CAPS_NO_VISION,
    ...overrides,
  });
}

function imageMessage(): ChatMessage[] {
  return [{ role: 'user', content: 'What is in this image?', inlineData: [image] }];
}

beforeAll(() => {
  ProtocolRegistry.register(new CaptureProtocolAdapter());
});

beforeEach(() => {
  capture.messages = undefined;
  describeFn.mockReset();
  describeFn.mockResolvedValue('A red square.');
  setImageDescriberForTests(
    new ImageDescriberService({
      env: { ZAVORTH_VISION_PROVIDER: 'openai', ZAVORTH_VISION_MODEL: 'gpt-4o' },
      describeFn,
    }),
  );
});

afterEach(() => {
  setLiveVisionDepsForTests(null);
});

afterAll(() => {
  setImageDescriberForTests(null);
});

describe('ZavorthUniversalAdapter image routing', () => {
  it('passes images through natively when the model supports vision', async () => {
    const adapter = makeAdapter({ modelCapabilities: CAPS_VISION });
    await adapter.chat(imageMessage());

    expect(describeFn).not.toHaveBeenCalled();
    expect(capture.messages?.[0].inlineData).toEqual([image]);
  });

  it('describes images and replaces them with notes when the model lacks vision (auto)', async () => {
    const adapter = makeAdapter({ imageInputMode: 'auto' });
    await adapter.chat(imageMessage());

    expect(describeFn).toHaveBeenCalledTimes(1);
    expect(capture.messages?.[0].inlineData).toBeUndefined();
    expect(capture.messages?.[0].content).toContain('A red square.');
    expect(capture.messages?.[0].content).toContain('openai/gpt-4o');
  });

  it('falls back to native delivery when description fails in auto mode', async () => {
    describeFn.mockRejectedValue(new Error('quota exceeded'));
    const adapter = makeAdapter({ imageInputMode: 'auto' });

    await expect(adapter.chat(imageMessage())).resolves.toMatchObject({ content: 'ok' });
    expect(capture.messages?.[0].inlineData).toEqual([image]);
  });

  it('throws an actionable error when description fails in explicit text mode', async () => {
    describeFn.mockRejectedValue(new Error('quota exceeded'));
    const adapter = makeAdapter({ imageInputMode: 'text' });

    await expect(adapter.chat(imageMessage())).rejects.toThrow(
      /cannot be delivered.*ZAVORTH_VISION_PROVIDER.*ZAVORTH_IMAGE_INPUT_MODE=auto/s,
    );
    expect(capture.messages).toBeUndefined();
  });

  it('sends images natively in explicit native mode without describing', async () => {
    const adapter = makeAdapter({ imageInputMode: 'native' });
    await adapter.chat(imageMessage());

    expect(describeFn).not.toHaveBeenCalled();
    expect(capture.messages?.[0].inlineData).toEqual([image]);
  });

  it('does not invoke the describer for text-only messages', async () => {
    const adapter = makeAdapter({ imageInputMode: 'auto' });
    await adapter.chat([{ role: 'user', content: 'hello' }]);

    expect(describeFn).not.toHaveBeenCalled();
    expect(capture.messages?.[0].content).toBe('hello');
  });

  it('routes images the same way in streamChat', async () => {
    const adapter = makeAdapter({ imageInputMode: 'auto' });
    const events: LlmStreamEvent[] = [];
    for await (const event of adapter.streamChat!(imageMessage())) {
      events.push(event);
    }

    expect(describeFn).toHaveBeenCalledTimes(1);
    expect(capture.messages?.[0].inlineData).toBeUndefined();
    expect(capture.messages?.[0].content).toContain('A red square.');
    expect(events).toHaveLength(1);
  });
});

describe('ZavorthUniversalAdapter live catalog vision upgrade', () => {
  it('upgrades to native delivery when live catalog evidence arrives (flag on)', async () => {
    let attachment: boolean | undefined;
    const refreshCatalog = jest.fn(async () => {
      attachment = true;
    });
    setLiveVisionDepsForTests({
      env: { ZAVORTH_LIVE_CATALOG: '1' },
      refreshCatalog,
      lookupAttachment: () => attachment,
    });
    const adapter = makeAdapter({ imageInputMode: 'auto' });
    await adapter.chat(imageMessage());

    expect(refreshCatalog).toHaveBeenCalledTimes(1);
    expect(describeFn).not.toHaveBeenCalled();
    expect(capture.messages?.[0].inlineData).toEqual([image]);
  });

  it('keeps describing when the live flag is off (default behavior)', async () => {
    const refreshCatalog = jest.fn();
    setLiveVisionDepsForTests({
      env: {},
      refreshCatalog,
      lookupAttachment: () => false,
    });
    const adapter = makeAdapter({ imageInputMode: 'auto' });
    await adapter.chat(imageMessage());

    expect(refreshCatalog).not.toHaveBeenCalled();
    expect(describeFn).toHaveBeenCalledTimes(1);
    expect(capture.messages?.[0].inlineData).toBeUndefined();
  });

  it('honors an explicit plugin vision=false veto over live evidence', async () => {
    const refreshCatalog = jest.fn();
    setLiveVisionDepsForTests({
      env: { ZAVORTH_LIVE_CATALOG: '1' },
      refreshCatalog,
      lookupAttachment: () => true,
    });
    const adapter = makeAdapter({ imageInputMode: 'auto', pluginVision: false });
    await adapter.chat(imageMessage());

    expect(refreshCatalog).not.toHaveBeenCalled();
    expect(describeFn).toHaveBeenCalledTimes(1);
  });

  it('degrades to describing when the live refresh fails', async () => {
    setLiveVisionDepsForTests({
      env: { ZAVORTH_LIVE_CATALOG: '1' },
      refreshCatalog: jest.fn().mockRejectedValue(new Error('offline')),
      lookupAttachment: () => false,
    });
    const adapter = makeAdapter({ imageInputMode: 'auto' });
    await adapter.chat(imageMessage());

    expect(describeFn).toHaveBeenCalledTimes(1);
    expect(capture.messages?.[0].inlineData).toBeUndefined();
  });

  it('checks the live catalog at most once per adapter instance', async () => {
    let attachment: boolean | undefined;
    const refreshCatalog = jest.fn(async () => {
      attachment = true;
    });
    setLiveVisionDepsForTests({
      env: { ZAVORTH_LIVE_CATALOG: '1' },
      refreshCatalog,
      lookupAttachment: () => attachment,
    });
    const adapter = makeAdapter({ imageInputMode: 'auto' });
    await adapter.chat(imageMessage());
    await adapter.chat(imageMessage());

    expect(refreshCatalog).toHaveBeenCalledTimes(1);
    expect(describeFn).not.toHaveBeenCalled();
  });
});

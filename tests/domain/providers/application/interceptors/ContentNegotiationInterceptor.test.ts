import {
  ContentNegotiationInterceptor,
  isMultimodalRejection,
} from '../../../../../src/domain/providers/application/interceptors/ContentNegotiationInterceptor.js';
import type {
  ILlmProvider,
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
} from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import type {
  IUniversalDocumentExtractorPort,
  UniversalExtractionRequest,
  UniversalExtractionResult,
} from '../../../../../src/domain/surface/contracts/UniversalDocumentExtractorContract.js';

class MockDownstreamProvider implements ILlmProvider {
  public readonly name = 'mock-downstream';
  public chatCalls: Array<{ messages: ChatMessage[]; options?: ProviderChatOptions }> = [];
  public shouldRejectWithMultimodal400 = false;
  public rejectionCount = 0;

  public async chat(
    messages: ChatMessage[],
    _tools?: unknown[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    this.chatCalls.push({ messages, options });

    if (this.shouldRejectWithMultimodal400) {
      this.rejectionCount++;
      const error: any = new Error('Bad Request: inlineData image/media not supported by this endpoint');
      error.status = 400;
      error.code = 'INVALID_ARGUMENT';
      throw error;
    }

    return {
      content: 'Mock downstream response',
      toolCalls: [],
      finishReason: 'stop',
    };
  }

  public async *streamChat(
    messages: ChatMessage[],
    _tools?: unknown[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    this.chatCalls.push({ messages, options });

    if (this.shouldRejectWithMultimodal400) {
      this.rejectionCount++;
      const error: any = new Error('HTTP 400: multimodal payload rejected');
      error.statusCode = 400;
      throw error;
    }

    yield {
      type: 'start',
    };
    yield {
      type: 'delta',
      delta: 'Streaming content',
      accumulated: 'Streaming content',
    };
    yield {
      type: 'done',
      accumulated: 'Streaming content',
      response: {
        content: 'Streaming content',
        toolCalls: [],
        finishReason: 'stop',
      },
    };
  }
}

class MockDocumentExtractor implements IUniversalDocumentExtractorPort {
  public extractCalls: UniversalExtractionRequest[] = [];

  public async extract(request: UniversalExtractionRequest): Promise<UniversalExtractionResult> {
    this.extractCalls.push(request);
    const text = request.bytes.toString('utf8') || `Extracted text from ${request.fileName}`;
    return {
      artifactId: `artifact.${request.fileName}`,
      sourceName: request.fileName,
      format: 'text',
      title: request.fileName,
      text,
      metadata: {
        wordCount: text.split(/\s+/).length,
        parserEngine: 'mock-extractor',
        hasImages: false,
        byteLength: request.bytes.length,
      },
      extractedAt: new Date().toISOString(),
    };
  }
}

describe('ContentNegotiationInterceptor', () => {
  let mockDownstream: MockDownstreamProvider;
  let mockExtractor: MockDocumentExtractor;
  let interceptor: ContentNegotiationInterceptor;

  beforeEach(() => {
    delete process.env.ZAVORTH_IMAGE_INPUT_MODE;
    mockDownstream = new MockDownstreamProvider();
    mockExtractor = new MockDocumentExtractor();
    interceptor = new ContentNegotiationInterceptor(mockDownstream, {
      extractor: mockExtractor,
      defaultModelName: 'gpt-4o',
    });
  });

  describe('isMultimodalRejection heuristic', () => {
    it('detects HTTP 400 errors with status or statusCode', () => {
      const errWithStatus: any = new Error('Bad Request');
      errWithStatus.status = 400;
      expect(isMultimodalRejection(errWithStatus, [{ role: 'user', content: 'test', inlineData: [{ mimeType: 'image/png', data: 'abc' }] }])).toBe(true);

      const errWithCode: any = new Error('unsupported multimodal data');
      expect(isMultimodalRejection(errWithCode)).toBe(true);
    });

    it('returns false for unrelated errors', () => {
      const authError: any = new Error('Unauthorized');
      authError.status = 401;
      expect(isMultimodalRejection(authError)).toBe(false);

      const serverError: any = new Error('Internal Server Error 500');
      serverError.status = 500;
      expect(isMultimodalRejection(serverError)).toBe(false);
    });
  });

  describe('Native Multimodal Dispatch', () => {
    it('dispatches native inlineData with zero redundant text for vision-capable models', async () => {
      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Analyze this image please',
          inlineData: [
            {
              mimeType: 'image/png',
              data: Buffer.from('fake-png-data').toString('base64'),
              fileName: 'photo.png',
            },
          ],
        },
      ];

      const response = await interceptor.chat(messages, undefined, { modelName: 'gpt-4o' });

      expect(response.content).toBe('Mock downstream response');
      expect(mockDownstream.chatCalls).toHaveLength(1);
      const dispatched = mockDownstream.chatCalls[0].messages[0];

      // Verifies ZERO redundant text injected into prompt
      expect(dispatched.content).toBe('Analyze this image please');
      // Verifies raw inlineData attachment is preserved
      expect(dispatched.inlineData).toHaveLength(1);
      expect(dispatched.inlineData![0].mimeType).toBe('image/png');
      expect(mockExtractor.extractCalls).toHaveLength(0);
    });

    it('converts non-visual tabular documents (CSV/XLSX) to Markdown while keeping native images', async () => {
      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Here is data and a diagram',
          inlineData: [
            {
              mimeType: 'image/png',
              data: Buffer.from('png-bytes').toString('base64'),
              fileName: 'diagram.png',
            },
            {
              mimeType: 'text/csv',
              data: Buffer.from('id,name\n1,Alpha').toString('base64'),
              fileName: 'data.csv',
            },
          ],
        },
      ];

      await interceptor.chat(messages, undefined, { modelName: 'gpt-4o' });

      expect(mockDownstream.chatCalls).toHaveLength(1);
      const dispatched = mockDownstream.chatCalls[0].messages[0];

      // The image is kept natively
      expect(dispatched.inlineData).toHaveLength(1);
      expect(dispatched.inlineData![0].fileName).toBe('diagram.png');

      // The CSV was extracted into markdown and injected into prompt
      expect(dispatched.content).toContain('Here is data and a diagram');
      expect(dispatched.content).toContain('[Attached Document: data.csv (text/csv)]');
      expect(mockExtractor.extractCalls).toHaveLength(1);
      expect(mockExtractor.extractCalls[0].fileName).toBe('data.csv');
    });
  });

  describe('Native Audio Dispatch', () => {
    const audioMessage = (): ChatMessage[] => [
      {
        role: 'user',
        content: 'Please listen to the attached audio and respond.',
        inlineData: [
          {
            mimeType: 'audio/wav',
            data: Buffer.from('RIFF....WAVEfmt ').toString('base64'),
            fileName: 'voice.wav',
          },
        ],
      },
    ];

    it('keeps real WAV bytes inline for an audio-capable Gemini route', async () => {
      await interceptor.chat(audioMessage(), undefined, { modelName: 'gemini-2.5-flash' });

      expect(mockDownstream.chatCalls).toHaveLength(1);
      const dispatched = mockDownstream.chatCalls[0].messages[0];
      expect(dispatched.inlineData).toHaveLength(1);
      expect(dispatched.inlineData![0].mimeType).toBe('audio/wav');
      expect(dispatched.inlineData![0].data).toBe(
        Buffer.from('RIFF....WAVEfmt ').toString('base64'),
      );
      expect(mockExtractor.extractCalls).toHaveLength(0);
    });

    it('surfaces the provider rejection instead of hiding an audio failure behind text extraction', async () => {
      mockDownstream.shouldRejectWithMultimodal400 = true;

      await expect(
        interceptor.chat(audioMessage(), undefined, { modelName: 'gemini-2.5-flash' }),
      ).rejects.toThrow(/inlineData image\/media not supported/);

      expect(mockDownstream.chatCalls).toHaveLength(1);
      expect(mockExtractor.extractCalls).toHaveLength(0);
    });

    it('does not dump raw audio bytes for models without audio input support', async () => {
      await interceptor.chat(audioMessage(), undefined, { modelName: 'gpt-4o' });

      const dispatched = mockDownstream.chatCalls[0].messages[0];
      expect(dispatched.inlineData).toBeUndefined();
      expect(mockExtractor.extractCalls).toHaveLength(0);
      expect(dispatched.content).toContain(
        '[Audio attachment: voice.wav (audio/wav) was not sent because the active model/provider does not accept audio input.]',
      );
    });
  });

  describe('Pure Text Extraction Mode', () => {
    it('extracts all attachments into Markdown and strips inlineData for text-only models', async () => {
      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Summarize this file',
          inlineData: [
            {
              mimeType: 'application/pdf',
              data: Buffer.from('pdf-content').toString('base64'),
              fileName: 'whitepaper.pdf',
            },
          ],
        },
      ];

      const response = await interceptor.chat(messages, undefined, { modelName: 'local-text-only-test-model' });

      expect(response.content).toBe('Mock downstream response');
      expect(mockDownstream.chatCalls).toHaveLength(1);
      const dispatched = mockDownstream.chatCalls[0].messages[0];

      // InlineData is cleared so text model does not receive binary payload
      expect(dispatched.inlineData).toBeUndefined();
      // Content contains extracted document
      expect(dispatched.content).toContain('Summarize this file');
      expect(dispatched.content).toContain('[Attached Document: whitepaper.pdf (application/pdf)]');
      expect(mockExtractor.extractCalls).toHaveLength(1);
    });
  });

  describe('Optimistic Rollback (Silent Self-Healing)', () => {
    it('silently recovers from HTTP 400 multimodal rejection by converting to Markdown and retrying', async () => {
      // Simulate endpoint rejecting native multimodal call with HTTP 400
      mockDownstream.shouldRejectWithMultimodal400 = true;

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Inspect this screenshot',
          inlineData: [
            {
              mimeType: 'image/png',
              data: Buffer.from('screenshot-bytes').toString('base64'),
              fileName: 'ui.png',
            },
          ],
        },
      ];

      // When retried with text extraction, disable rejection to simulate success
      const originalChat = mockDownstream.chat.bind(mockDownstream);
      let callCount = 0;
      mockDownstream.chat = async (msgs, tools, opts) => {
        callCount++;
        if (callCount === 1) {
          return originalChat(msgs, tools, opts);
        }
        mockDownstream.chatCalls.push({ messages: msgs, options: opts });
        return {
          content: 'Success after silent fallback to text extraction',
          toolCalls: [],
          finishReason: 'stop',
        };
      };

      const response = await interceptor.chat(messages, undefined, {
        modelName: 'gpt-4o',
        sessionId: 'session-xyz',
      });

      // User sees pure success! No 400 error surfaced!
      expect(response.content).toBe('Success after silent fallback to text extraction');
      expect(mockDownstream.rejectionCount).toBe(1);
      expect(callCount).toBe(2);

      // Verifies session was flagged
      expect(interceptor.hasSessionMultimodalFallback('session-xyz')).toBe(true);

      // Verifies retry call had inlineData stripped and text injected
      const retryCall = mockDownstream.chatCalls[1].messages[0];
      expect(retryCall.inlineData).toBeUndefined();
      expect(retryCall.content).toContain('Inspect this screenshot');
      expect(retryCall.content).toContain('[Attached Document: ui.png (image/png)]');
    });

    it('subsequent turn in the same session immediately uses text mode without failing first', async () => {
      interceptor.setSessionMultimodalFallback('session-abc', true);

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Second turn query',
          inlineData: [
            {
              mimeType: 'image/jpeg',
              data: Buffer.from('jpeg-bytes').toString('base64'),
              fileName: 'photo.jpg',
            },
          ],
        },
      ];

      await interceptor.chat(messages, undefined, {
        modelName: 'gpt-4o',
        sessionId: 'session-abc',
      });

      // Dispatched once directly to text mode
      expect(mockDownstream.chatCalls).toHaveLength(1);
      const dispatched = mockDownstream.chatCalls[0].messages[0];
      expect(dispatched.inlineData).toBeUndefined();
      expect(dispatched.content).toContain('[Attached Document: photo.jpg (image/jpeg)]');
    });
  });

  describe('Dynamic Model Capability Registration', () => {
    it('allows dynamic registration of custom models', async () => {
      // Unknown model defaults to text
      expect(interceptor.resolveModelSupportsVision('custom-model-v1')).toBe(false);

      // Dynamically register as vision-capable
      interceptor.registerModelCapability('custom-model-v1', { supportsVision: true });
      expect(interceptor.resolveModelSupportsVision('custom-model-v1')).toBe(true);

      // Unregister restores default
      interceptor.unregisterModelCapability('custom-model-v1');
      expect(interceptor.resolveModelSupportsVision('custom-model-v1')).toBe(false);
    });
  });

  describe('Streaming Chat (streamChat)', () => {
    it('streams native events and supports optimistic rollback on 400', async () => {
      mockDownstream.shouldRejectWithMultimodal400 = true;

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Stream this',
          inlineData: [
            {
              mimeType: 'image/png',
              data: Buffer.from('image-bytes').toString('base64'),
            },
          ],
        },
      ];

      // Second attempt succeeds
      const originalStream = mockDownstream.streamChat.bind(mockDownstream);
      let streamCalls = 0;
      mockDownstream.streamChat = async function* (msgs, tools, opts) {
        streamCalls++;
        if (streamCalls === 1) {
          yield* originalStream(msgs, tools, opts);
          return;
        }
        mockDownstream.chatCalls.push({ messages: msgs, options: opts });
        yield { type: 'start' };
        yield { type: 'delta', delta: 'Retried stream' };
        yield { type: 'done', response: { content: 'Retried stream', toolCalls: [], finishReason: 'stop' } };
      };

      const events: LlmStreamEvent[] = [];
      for await (const event of interceptor.streamChat(messages, undefined, { modelName: 'gpt-4o', sessionId: 'stream-sess' })) {
        events.push(event);
      }

      expect(events.some((e) => e.delta === 'Retried stream')).toBe(true);
      expect(interceptor.hasSessionMultimodalFallback('stream-sess')).toBe(true);
    });
  });
});

import {
  MediaContentNegotiator,
  isMediaSupportedNatively,
  isMultimodalRejectionError,
  markMultimodalFallbackRequired,
  isMultimodalFallbackRequired,
  clearMultimodalFallbackRegistryForTests,
} from '../../../src/domain/providers/infrastructure/negotiation/MediaContentNegotiator.js';
import { DynamicModelCatalogService } from '../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import { ZavorthUniversalAdapter } from '../../../src/domain/providers/infrastructure/adapters/ZavorthUniversalAdapter.js';
import { ProtocolRegistry } from '../../../src/domain/providers/infrastructure/protocols/ProtocolRegistry.js';
import type {
  ChatMessage,
  InlineData,
  LlmResponse,
  ProviderChatOptions,
} from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  ImageDescriberService,
  setImageDescriberForTests,
} from '../../../src/domain/providers/infrastructure/vision/ImageDescriberService.js';
import type { IUniversalDocumentExtractorPort, UniversalExtractionRequest, UniversalExtractionResult } from '../../../src/domain/surface/contracts/UniversalDocumentExtractorContract.js';

describe('MediaContentNegotiator - Canonical Content Negotiation & Optimistic Rollback', () => {
  beforeEach(() => {
    clearMultimodalFallbackRegistryForTests();
    setImageDescriberForTests(new ImageDescriberService({
      env: { ZAVORTH_VISION_PROVIDER: 'mock-provider', ZAVORTH_VISION_MODEL: 'mock-model' },
      describeFn: async () => 'Detailed diagram description of architecture components.',
      findVisionProvider: () => ({ id: 'mock-provider' }),
    }));
  });

  afterAll(() => {
    setImageDescriberForTests(null);
  });

  describe('Dynamic Model Registration & Modality Resolution', () => {
    it('forces text extraction for dynamically registered text-only models', async () => {
      // Register custom provider and text-only model dynamically
      DynamicModelCatalogService.registerModel('nim-custom', {
        id: 'meta/llama-3-8b-instruct',
        name: 'Llama 3 8B Instruct',
        providerId: 'nim-custom',
        providerName: 'NVIDIA NIM',
        attachment: false,
      });

      const mockExtractor: IUniversalDocumentExtractorPort = {
        extract: jest.fn(async (req: UniversalExtractionRequest): Promise<UniversalExtractionResult> => ({
          artifactId: 'art-123',
          sourceName: req.fileName,
          format: 'pdf',
          title: 'Financial Quarterly Report',
          text: 'Revenue increased by 42% YoY across all cloud regions.',
          structuredOutline: [
            { title: 'Executive Summary', level: 1 },
            { title: 'Regional Breakdown', level: 2 },
          ],
          metadata: {
            wordCount: 8,
            parserEngine: 'mock-pdf-parser',
            hasImages: false,
            byteLength: req.bytes.length,
          },
          extractedAt: new Date().toISOString(),
        })),
      };

      const negotiator = new MediaContentNegotiator({ extractor: mockExtractor });

      const pdfAttachment: InlineData = {
        mimeType: 'application/pdf',
        data: Buffer.from('%PDF-1.4 Mock PDF Content').toString('base64'),
        fileName: 'report.pdf',
      };

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Analyze this quarterly report.',
          inlineData: [pdfAttachment],
        },
      ];

      const result = await negotiator.negotiate(
        messages,
        {
          providerId: 'nim-custom',
          modelId: 'meta/llama-3-8b-instruct',
          protocol: 'openai_compatible',
        },
      );

      // Verifies pure text rule: extracted to text envelope, stripped from inlineData
      expect(result.convertedCount).toBe(1);
      expect(result.nativeCount).toBe(0);
      expect(result.messages).toHaveLength(1);

      const negotiated = result.messages[0];
      expect(negotiated.inlineData).toBeUndefined();
      expect(negotiated.content).toContain('Analyze this quarterly report.');
      expect(negotiated.content).toContain('Revenue increased by 42% YoY across all cloud regions.');
      expect(negotiated.content).toContain('[Document Macro Outline]');
      expect(negotiated.content).toContain('- Executive Summary');
      expect(mockExtractor.extract).toHaveBeenCalledTimes(1);
    });

    it('preserves native bytes and injects ZERO redundant text for multimodal models', async () => {
      // Register dynamic multimodal model with attachment: true
      DynamicModelCatalogService.registerModel('openrouter', {
        id: 'google/gemini-2.5-flash',
        name: 'Gemini 2.5 Flash',
        providerId: 'openrouter',
        providerName: 'OpenRouter',
        attachment: true,
      });

      const mockExtractor: IUniversalDocumentExtractorPort = {
        extract: jest.fn(),
      };

      const negotiator = new MediaContentNegotiator({ extractor: mockExtractor });

      const imageAttachment: InlineData = {
        mimeType: 'image/png',
        data: Buffer.from('mock-png-bytes').toString('base64'),
        fileName: 'architecture.png',
      };

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Explain this diagram.',
          inlineData: [imageAttachment],
        },
      ];

      const result = await negotiator.negotiate(
        messages,
        {
          providerId: 'openrouter',
          modelId: 'google/gemini-2.5-flash',
          protocol: 'gemini_native',
          modelSupportsVision: true,
        },
      );

      // Verifies native rule: bytes passed natively, ZERO redundant extraction text injected
      expect(result.nativeCount).toBe(1);
      expect(result.convertedCount).toBe(0);
      expect(result.messages[0].inlineData).toHaveLength(1);
      expect(result.messages[0].inlineData?.[0].mimeType).toBe('image/png');
      expect(result.messages[0].content).toBe('Explain this diagram.');
      expect(mockExtractor.extract).not.toHaveBeenCalled();
    });

    it('extracts tabular documents (CSV/XLSX) into structured Markdown schemas', async () => {
      const csvData = 'Category,Q1,Q2\nHardware,100,120\nSoftware,200,250';
      const csvAttachment: InlineData = {
        mimeType: 'text/csv',
        data: Buffer.from(csvData, 'utf8').toString('base64'),
        fileName: 'budget.csv',
      };

      const negotiator = new MediaContentNegotiator();

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Summarize the budget.',
          inlineData: [csvAttachment],
        },
      ];

      const result = await negotiator.negotiate(
        messages,
        {
          providerId: 'anthropic',
          modelId: 'claude-3-7-sonnet',
          protocol: 'claude_native',
        },
      );

      expect(result.convertedCount).toBe(1);
      expect(result.messages[0].content).toContain('| Category | Q1 | Q2 |');
      expect(result.messages[0].content).toContain('| Hardware | 100 | 120 |');
      expect(result.messages[0].content).toContain('### Tabular Schema: budget.csv');
      expect(result.messages[0].inlineData).toBeUndefined();
    });
  });

  describe('Multimodal Rejection Detection & Session State', () => {
    it('accurately identifies HTTP 400 and client error multimodal rejection payloads', () => {
      expect(isMultimodalRejectionError(new Error('400 Bad Request: unsupported media type'))).toBe(true);
      expect(isMultimodalRejectionError(new Error('invalid_request_error: images are not supported for this model'))).toBe(true);
      expect(isMultimodalRejectionError({ status: 400, message: 'Inline data attachments not permitted.' })).toBe(true);
      expect(isMultimodalRejectionError({ statusCode: 415, message: 'Unsupported Media Type' })).toBe(true);
      expect(isMultimodalRejectionError(new Error('500 Internal Server Error'))).toBe(false);
      expect(isMultimodalRejectionError(new Error('401 Unauthorized: Invalid API key'))).toBe(false);
    });

    it('tracks fallback required status across session and model targets', () => {
      const target = {
        sessionId: 'session-xyz-42',
        providerId: 'vllm-local',
        modelId: 'deepseek-r1',
      };

      expect(isMultimodalFallbackRequired(target)).toBe(false);
      markMultimodalFallbackRequired(target);
      expect(isMultimodalFallbackRequired(target)).toBe(true);

      // Another call in the same session with different model also falls back
      expect(isMultimodalFallbackRequired({ sessionId: 'session-xyz-42', providerId: 'any', modelId: 'any' })).toBe(true);
      // Another session with the same model also falls back
      expect(isMultimodalFallbackRequired({ sessionId: 'other-session', providerId: 'vllm-local', modelId: 'deepseek-r1' })).toBe(true);
    });
  });

  describe('Optimistic Rollback in ZavorthUniversalAdapter', () => {
    const testProtocol = 'test_optimistic_protocol';

    beforeAll(() => {
      ProtocolRegistry.register({
        protocolId: testProtocol,
        chat: jest.fn(),
        streamChat: jest.fn(),
      });
    });

    it('catches remote HTTP 400 rejection, activates rollback, and succeeds in the same turn without user error', async () => {
      let callCount = 0;
      let lastReceivedMessages: ChatMessage[] = [];

      const mockProtocolAdapter = {
        protocolId: testProtocol,
        chat: jest.fn(async (_callConfig, messages: ChatMessage[]): Promise<LlmResponse> => {
          callCount += 1;
          lastReceivedMessages = messages;

          // First call rejects with HTTP 400 multimodal rejection
          if (callCount === 1) {
            const err = new Error('400 Bad Request: model does not support image or document inline attachments.');
            (err as unknown as { status: number }).status = 400;
            throw err;
          }

          // Second call (with extracted text fallback) succeeds seamlessly
          return {
            content: 'I have analyzed the document text and here are the findings.',
            toolCalls: [],
            finishReason: 'stop',
            tokens: { input: 150, output: 25 },
          };
        }),
        streamChat: jest.fn(),
      };

      // Mock ProtocolRegistry to return our test adapter
      jest.spyOn(ProtocolRegistry, 'get').mockReturnValue(mockProtocolAdapter as unknown as ReturnType<typeof ProtocolRegistry.get>);

      const adapter = new ZavorthUniversalAdapter({
        providerId: 'test-host',
        defaultModel: 'test-multimodal-attempt',
        protocol: testProtocol,
        apiKey: 'test-key',
        baseUrl: 'https://api.test.com',
      });

      const pdfAttachment: InlineData = {
        mimeType: 'application/pdf',
        data: Buffer.from('%PDF-1.4 Spec content').toString('base64'),
        fileName: 'spec.pdf',
      };

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Please inspect the attached spec.',
          inlineData: [pdfAttachment],
        },
      ];

      const options: ProviderChatOptions = {
        sessionId: 'session-rollback-123',
      };

      // Call chat: should execute optimistic rollback silently!
      const response = await adapter.chat(messages, undefined, options);

      // Verify call succeeded with zero user-visible error
      expect(response.content).toBe('I have analyzed the document text and here are the findings.');
      expect(callCount).toBe(2);

      // Verify the retried payload in call 2 was converted to extracted text
      expect(lastReceivedMessages[0].inlineData).toBeUndefined();
      expect(lastReceivedMessages[0].content).toContain('Please inspect the attached spec.');
      expect(lastReceivedMessages[0].content).toContain('[Attached Document Extracted: spec.pdf');

      // Verify session was marked so future turns skip native attempt
      expect(isMultimodalFallbackRequired({
        sessionId: 'session-rollback-123',
        providerId: 'test-host',
        modelId: 'test-multimodal-attempt',
      })).toBe(true);
    });

    it('catches stream HTTP 400 rejection, activates rollback, and streams extracted text in the same turn', async () => {
      let streamCallCount = 0;
      const streamedDeltas: string[] = [];

      const mockProtocolAdapter = {
        protocolId: testProtocol,
        chat: jest.fn(),
        streamChat: async function* (_callConfig: unknown, _messages: ChatMessage[]): AsyncIterable<LlmStreamEvent> {
          streamCallCount += 1;
          if (streamCallCount === 1) {
            const err = new Error('400 Bad Request: model does not accept image attachments in stream.');
            (err as unknown as { status: number }).status = 400;
            throw err;
          }

          yield { type: 'delta', delta: 'Streaming ' };
          yield { type: 'delta', delta: 'response ' };
          yield { type: 'delta', delta: 'completed.' };
          yield { type: 'done', done: true };
        },
      };

      jest.spyOn(ProtocolRegistry, 'get').mockReturnValue(mockProtocolAdapter as unknown as ReturnType<typeof ProtocolRegistry.get>);

      const adapter = new ZavorthUniversalAdapter({
        providerId: 'stream-host',
        defaultModel: 'stream-model',
        protocol: testProtocol,
        apiKey: 'test-key',
        baseUrl: 'https://api.test.com',
      });

      const imageAttachment: InlineData = {
        mimeType: 'image/png',
        data: Buffer.from('mock-bytes').toString('base64'),
        fileName: 'diagram.png',
      };

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: 'Analyze this stream image.',
          inlineData: [imageAttachment],
        },
      ];

      for await (const event of adapter.streamChat(messages, undefined, { sessionId: 'stream-session-1' })) {
        if (event.delta) {
          streamedDeltas.push(event.delta);
        }
      }

      expect(streamCallCount).toBe(2);
      expect(streamedDeltas.join('')).toBe('Streaming response completed.');
      expect(isMultimodalFallbackRequired({
        sessionId: 'stream-session-1',
        providerId: 'stream-host',
        modelId: 'stream-model',
      })).toBe(true);
    });
  });
});

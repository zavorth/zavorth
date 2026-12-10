import type { RequestOptions } from '@google/generative-ai';

import { config, getModelForProvider } from '../../../../shared/config/index.js';

import {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import { GeminiTransport } from '../transports/GeminiTransport.js';

export class GeminiProvider implements ILlmProvider {
  public readonly name = 'gemini';

  private readonly transport: GeminiTransport;

  constructor() {
    const settings = config.getProviderSettings('gemini');
    const keys =
      settings.keyPool && settings.keyPool.length > 0
        ? settings.keyPool
        : [String(settings.apiKey || '')].filter(Boolean);

    if (keys.length === 0) {
      throw new Error('No GEMINI_API_KEY configurada no .env');
    }

    this.transport = new GeminiTransport(
      keys,
      config.geminiModel || getModelForProvider('gemini'),
      this.buildRequestOptions(),
    );
  }

  public chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    return this.transport.chat(messages, tools, options);
  }

  public streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    return this.transport.streamChat(messages, tools, options);
  }

  private buildRequestOptions(): RequestOptions | undefined {
    const requestOptions: RequestOptions = {};
    const settings = config.getProviderSettings('gemini');

    if (settings.baseUrl) {
      requestOptions.baseUrl = settings.baseUrl;
    }

    if (config.geminiApiVersion) {
      requestOptions.apiVersion = config.geminiApiVersion;
    }

    if (config.geminiApiClient) {
      requestOptions.apiClient = config.geminiApiClient;
    }

    if (config.geminiCustomHeaders && Object.keys(config.geminiCustomHeaders).length > 0) {
      requestOptions.customHeaders = config.geminiCustomHeaders;
    }

    return Object.keys(requestOptions).length > 0 ? requestOptions : undefined;
  }
}

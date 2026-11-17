/**
 * Google Gemini Universal LLM Adapter.
 * Native support for Gemini 2.5 Pro/Flash and Gemini 2.0 with function calling and thinking modes.
 */

import { safeFetch } from '../../../security/SafeFetchService.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { DynamicCostEstimator } from '../../../governance/pricing/DynamicCostEstimator.js';
import { parseGeminiUsage } from './GeminiAdapter.js';
import { PROVIDER_IDS } from '../../catalog/ProviderIdentifiers.js';
import { totalTokenCount } from '../../domain/ports/TokenUsage.js';
import type {
  LLMAdapter,
  ChatMessage,
  CompletionOptions,
  CompletionResult,
  StreamChunk,
  ModelMetadata,
  ToolCall,
  TokenUsage,
} from './LLMAdapterContract.js';

interface GoogleGenAiCandidate {
  content: {
    parts: Array<{
      text?: string;
      thought?: string;
      functionCall?: {
        name: string;
        args: Record<string, unknown>;
      };
    }>;
  };
  finishReason?: string;
}

interface GoogleGenAiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
  cachedContentTokenCount?: number;
  thoughtsTokenCount?: number;
}

interface GoogleGenAiResponse {
  candidates: GoogleGenAiCandidate[];
  usageMetadata?: GoogleGenAiUsageMetadata;
}

interface GoogleGenAiStreamCandidate {
  content: {
    parts: Array<{
      text?: string;
      thought?: string;
      functionCall?: {
        name: string;
        args: Record<string, unknown>;
      };
    }>;
  };
}

interface GoogleGenAiStreamResponse {
  candidates: GoogleGenAiStreamCandidate[];
  usageMetadata?: GoogleGenAiUsageMetadata;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseOptionalTokenCount(
  value: unknown,
  field: string,
): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`Google Gemini returned an invalid ${field} token count.`);
  }
  return value;
}

function parseUsageMetadata(value: unknown): GoogleGenAiUsageMetadata | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    throw new Error('Google Gemini returned invalid usage metadata.');
  }
  const promptTokenCount = parseOptionalTokenCount(value['promptTokenCount'], 'prompt');
  const candidatesTokenCount = parseOptionalTokenCount(value['candidatesTokenCount'], 'candidate');
  const totalTokenCount = parseOptionalTokenCount(value['totalTokenCount'], 'total');
  const cachedContentTokenCount = parseOptionalTokenCount(value['cachedContentTokenCount'], 'cached');
  const thoughtsTokenCount = parseOptionalTokenCount(value['thoughtsTokenCount'], 'thoughts');
  return {
    ...(promptTokenCount !== undefined ? { promptTokenCount } : {}),
    ...(candidatesTokenCount !== undefined ? { candidatesTokenCount } : {}),
    ...(totalTokenCount !== undefined ? { totalTokenCount } : {}),
    ...(cachedContentTokenCount !== undefined ? { cachedContentTokenCount } : {}),
    ...(thoughtsTokenCount !== undefined ? { thoughtsTokenCount } : {}),
  };
}

function parseParts(value: unknown): GoogleGenAiCandidate['content']['parts'] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error('Google Gemini returned invalid candidate parts.');
  }
  return value.map((partValue) => {
    if (!isRecord(partValue)) {
      throw new Error('Google Gemini returned an invalid candidate part.');
    }
    const text = partValue['text'];
    const thought = partValue['thought'];
    const functionCallValue = partValue['functionCall'];
    if (text !== undefined && typeof text !== 'string') {
      throw new Error('Google Gemini returned invalid candidate text.');
    }
    if (thought !== undefined && typeof thought !== 'string') {
      throw new Error('Google Gemini returned invalid candidate thought content.');
    }
    if (functionCallValue !== undefined && !isRecord(functionCallValue)) {
      throw new Error('Google Gemini returned an invalid function call.');
    }
    const functionCall = functionCallValue
      ? {
          name: typeof functionCallValue['name'] === 'string' ? functionCallValue['name'] : '',
          args: isRecord(functionCallValue['args']) ? functionCallValue['args'] : {},
        }
      : undefined;
    return {
      ...(typeof text === 'string' ? { text } : {}),
      ...(typeof thought === 'string' ? { thought } : {}),
      ...(functionCall ? { functionCall } : {}),
    };
  });
}

function parseCandidates(value: unknown): GoogleGenAiCandidate[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error('Google Gemini returned invalid candidates.');
  }
  return value.map((candidateValue) => {
    if (!isRecord(candidateValue) || !isRecord(candidateValue['content'])) {
      throw new Error('Google Gemini returned an invalid candidate.');
    }
    const finishReason = candidateValue['finishReason'];
    if (finishReason !== undefined && typeof finishReason !== 'string') {
      throw new Error('Google Gemini returned an invalid candidate finish reason.');
    }
    return {
      content: { parts: parseParts(candidateValue['content']['parts']) },
      ...(typeof finishReason === 'string' ? { finishReason } : {}),
    };
  });
}

function parseGoogleGenAiResponse(value: unknown): GoogleGenAiResponse {
  if (!isRecord(value)) {
    throw new Error('Google Gemini returned an invalid response envelope.');
  }
  const usageMetadata = parseUsageMetadata(value['usageMetadata']);
  return {
    candidates: parseCandidates(value['candidates']),
    ...(usageMetadata ? { usageMetadata } : {}),
  };
}

function parseGoogleGenAiStreamResponse(value: unknown): GoogleGenAiStreamResponse {
  if (!isRecord(value)) {
    throw new Error('Google Gemini returned an invalid stream event.');
  }
  const usageMetadata = parseUsageMetadata(value['usageMetadata']);
  return {
    candidates: parseCandidates(value['candidates']),
    ...(usageMetadata ? { usageMetadata } : {}),
  };
}

function mapGoogleUsage(metadata: GoogleGenAiUsageMetadata | undefined): TokenUsage {
  const canonical = parseGeminiUsage(metadata);
  return {
    promptTokens: canonical.input,
    completionTokens: canonical.output,
    totalTokens: totalTokenCount(canonical),
    ...(canonical.cacheRead !== undefined ? { cacheReadTokens: canonical.cacheRead } : {}),
    ...(canonical.cacheWrite !== undefined ? { cacheWriteTokens: canonical.cacheWrite } : {}),
    ...(canonical.reasoning !== undefined ? { reasoningTokens: canonical.reasoning } : {}),
  };
}

export interface GoogleGenAiAdapterConfig {
  apiKey?: string;
  baseUrl?: string;
  defaultModel?: string;
  costEstimator?: (model: string, usage: {
    inputTokens: number;
    outputTokens: number;
    reasoningTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
  }) => number | null;
}

export class GoogleGenAiAdapter implements LLMAdapter {
  public readonly id = 'google';
  public readonly name = 'Google Gemini Engine';
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly customCostEstimator?: GoogleGenAiAdapterConfig['costEstimator'];

  constructor(config: GoogleGenAiAdapterConfig = {}) {
    this.baseUrl = (config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    this.apiKey = config.apiKey || process.env.GEMINI_API_KEY || '';
    this.defaultModel = config.defaultModel || process.env.GEMINI_MODEL || '';
    this.customCostEstimator = config.costEstimator;
  }

  public async complete(messages: ChatMessage[], options: CompletionOptions): Promise<CompletionResult> {
    const startTime = Date.now();
    const model = options.model || this.defaultModel;
    const body = this.buildRequestBody(messages, options);

    const url = `${this.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.apiKey ? { 'x-goog-api-key': this.apiKey } : {}),
      ...(options.customHeaders || {}),
    };

    try {
      const response = await safeFetch(
        url,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: options.signal,
        },
        { serviceName: this.name }
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status} from Google Gemini: ${errorText}`);
      }

      const data = parseGoogleGenAiResponse(await response.json());
      const candidate = data.candidates?.[0] ?? {
        content: { parts: [] },
        finishReason: 'STOP',
      };
      const parts = candidate.content.parts || [];

      let textContent = '';
      let reasoningContent: string | undefined;
      const toolCalls: ToolCall[] = [];

      for (const part of parts) {
        if (part.text) {
          textContent += part.text;
        }
        if (part.thought) {
          reasoningContent = (reasoningContent ? reasoningContent + '\n' : '') + part.thought;
        }
        if (part.functionCall) {
          toolCalls.push({
            id: `call_${Date.now()}_${toolCalls.length}`,
            type: 'function',
            function: {
              name: part.functionCall.name || '',
              arguments: JSON.stringify(part.functionCall.args || {}),
            },
          });
        }
      }

      const usage = mapGoogleUsage(data.usageMetadata);

      const costUsd = this.customCostEstimator
        ? this.customCostEstimator(model, {
            inputTokens: usage.promptTokens,
            outputTokens: usage.completionTokens,
            ...(usage.reasoningTokens !== undefined
              ? { reasoningTokens: usage.reasoningTokens }
              : {}),
            ...(usage.cacheReadTokens !== undefined
              ? { cacheReadTokens: usage.cacheReadTokens }
              : {}),
            ...(usage.cacheWriteTokens !== undefined
              ? { cacheWriteTokens: usage.cacheWriteTokens }
              : {}),
          })
        : DynamicCostEstimator.calculate({
            modelId: model,
            providerId: PROVIDER_IDS.gemini,
            inputTokens: usage.promptTokens,
            outputTokens: usage.completionTokens,
            ...(usage.reasoningTokens !== undefined
              ? { reasoningTokens: usage.reasoningTokens }
              : {}),
            ...(usage.cacheReadTokens !== undefined
              ? { cacheReadTokens: usage.cacheReadTokens }
              : {}),
            ...(usage.cacheWriteTokens !== undefined
              ? { cacheWriteTokens: usage.cacheWriteTokens }
              : {}),
          }).totalCostUsd;

      return {
        content: textContent,
        reasoningContent,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        finishReason: (candidate.finishReason === 'STOP' ? 'stop' : candidate.finishReason?.toLowerCase()) as 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'error' || 'stop',
        usage,
        model,
        provider: this.name,
        latencyMs: Date.now() - startTime,
        costUsd,
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      throw new Error(`[Google Gemini] Request failed: ${err.message}`);
    }
  }

  public async *streamComplete(messages: ChatMessage[], options: CompletionOptions): AsyncIterable<StreamChunk> {
    const model = options.model || this.defaultModel;
    const body = this.buildRequestBody(messages, options);

    const url = `${this.baseUrl}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.apiKey ? { 'x-goog-api-key': this.apiKey } : {}),
      ...(options.customHeaders || {}),
    };

    const response = await safeFetch(
      url,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: options.signal,
      },
      { serviceName: this.name }
    );

    if (!response.ok || !response.body) {
      const errorText = await response.text();
      throw new Error(`HTTP ${response.status} from Google Gemini stream: ${errorText}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let lastUsage: TokenUsage | undefined;
    let streamFinished = false;

    const parseSseLines = (lines: string[]): {
      readonly finished: boolean;
      readonly events: GoogleGenAiStreamResponse[];
    } => {
      const events: GoogleGenAiStreamResponse[] = [];
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const dataText = trimmed.slice(5).trim();
        if (dataText === '[DONE]') {
          return { finished: true, events };
        }
        if (!dataText) continue;

        let parsed: unknown;
        try {
          parsed = JSON.parse(dataText);
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(`Google Gemini returned an invalid stream event: ${message}`);
        }
        events.push(parseGoogleGenAiStreamResponse(parsed));
      }
      return { finished: false, events };
    };

    function* emitEvent(event: GoogleGenAiStreamResponse): Generator<StreamChunk, void, unknown> {
      if (event.usageMetadata) {
        lastUsage = mapGoogleUsage(event.usageMetadata);
      }
      const candidate = event.candidates[0];
      if (!candidate) return;

      for (const part of candidate.content.parts) {
        if (part.text) {
          yield { deltaText: part.text };
        }
        if (part.thought) {
          yield { deltaText: '', deltaReasoning: part.thought };
        }
        if (part.functionCall) {
          yield {
            deltaText: '',
            toolCallDeltas: [
              {
                index: 0,
                name: part.functionCall.name,
                arguments: JSON.stringify(part.functionCall.args),
              },
            ],
          };
        }
      }
    }

    try {
      while (!streamFinished) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          const parsed = parseSseLines(buffer.split('\n'));
          for (const event of parsed.events) {
            yield* emitEvent(event);
          }
          streamFinished = true;
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        const parsed = parseSseLines(lines);
        for (const event of parsed.events) {
          yield* emitEvent(event);
        }
        streamFinished = parsed.finished;
      }
    } finally {
      reader.releaseLock();
    }

    yield {
      deltaText: '',
      finishReason: 'stop',
      ...(lastUsage ? { usage: lastUsage } : {}),
    };
  }

  public async listModels(): Promise<ModelMetadata[]> {
    try {
      const res = await safeFetch(`${this.baseUrl}/models`, {
        headers: this.apiKey ? { 'x-goog-api-key': this.apiKey } : {},
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { models?: Array<{ name: string; displayName?: string }> };
      return (data.models || []).map((m) => ({
        id: m.name.replace(/^models\//, ''),
        provider: 'Google',
        displayName: m.displayName || m.name.replace(/^models\//, ''),
        contextWindow: 0,
        maxOutputTokens: 0,
        supportsTools: true,
        supportsVision: true,
        supportsReasoning: true,
      }));
    } catch {
      return [];
    }
  }

  public async validateConfig(): Promise<{ valid: boolean; reason?: string }> {
    if (!this.apiKey) {
      return { valid: false, reason: 'GEMINI_API_KEY is not configured.' };
    }
    return { valid: true };
  }

  private buildRequestBody(messages: ChatMessage[], options: CompletionOptions): Record<string, unknown> {
    const contents: Array<Record<string, unknown>> = [];
    let systemInstruction: Record<string, unknown> | undefined = undefined;

    for (const m of messages) {
      if (m.role === 'system') {
        systemInstruction = {
          parts: [{ text: m.content }],
        };
      } else if (m.role === 'tool') {
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: m.name || 'tool',
                response: { output: m.content },
              },
            },
          ],
        });
      } else {
        const parts: Array<Record<string, unknown>> = [];
        if (m.content) parts.push({ text: m.content });
        if (m.toolCalls) {
          for (const tc of m.toolCalls) {
            let argsObj = {};
            try {
              argsObj = JSON.parse(tc.function.arguments || '{}');
            } catch {
              // fallback
            }
            parts.push({
              functionCall: {
                name: tc.function.name,
                args: argsObj,
              },
            });
          }
        }
        contents.push({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts,
        });
      }
    }

    const payload: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: options.temperature ?? 0.7,
        maxOutputTokens: options.maxTokens ?? 8192,
      },
    };

    if (systemInstruction) {
      payload.systemInstruction = systemInstruction;
    }

    if (options.tools && options.tools.length > 0) {
      payload.tools = [
        {
          functionDeclarations: options.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ];
    }

    return payload;
  }
}

/**
 * LlmCanvasGenerationStreamAdapter — streaming canvas generation on top of
 * the monorepo's canonical model execution client.
 *
 * STREAMING INVESTIGATION VERDICT (see CANVAS_STREAM_ADAPTER_MODE):
 * a REAL native streaming API exists in the provider stack —
 * - LlmRuntimeService exposes `streamChat(messages)` as an async generator
 *   yielding LlmRuntimeStreamEvent (type 'delta' with incremental text,
 *   terminal 'done' carrying the full response);
 * - LlmRunOptions carries `stream: { mode, onEvent }` delta callbacks;
 * - the provider layer implements `ILlmProvider.streamChat` (async
 *   iterables) across OpenAI/Anthropic/Gemini/Codex/Bedrock/Ollama/
 *   OpenRouter/Gateway transports, with the OpenAI-compatible transports
 *   literally sending `stream: true`.
 * The canvas-facing LlmChatClient structural port only declares the
 * single-shot `chat`, so this adapter feature-detects `streamChat` on the
 * injected client: present (the production LlmRuntimeService) → native
 * delta streaming; absent → an honest single full-text chunk via the
 * existing single-shot completion. NO token pacing is ever fabricated.
 *
 * Wire contract: yields { type: 'chunk', text } per real delta, then
 * { type: 'done', document: parsePartialCanvasDocument(fullText) } (may be
 * null). Any throw maps to a single { type: 'error', message } — the
 * iterator NEVER throws.
 */

import type { LlmChatClient, LlmChatMessage } from './LlmCanvasGenerationAdapter.js';
import type { CanvasGenerationRequest } from '../../domain/ICanvasGenerationProviderPort.js';
import {
  parsePartialCanvasDocument,
  type CanvasGenerationStreamEvent,
  type ICanvasGenerationStreamPort,
} from '../../application/services/CanvasStreamingGenerationService.js';

/**
 * Adapter capability mode. 'native': real streaming APIs were found in the
 * provider runtime and the adapter streams real deltas whenever the injected
 * client exposes streamChat (falling back honestly to one full-text chunk
 * for clients that only satisfy the single-shot chat port).
 */
export const CANVAS_STREAM_ADAPTER_MODE: 'native' | 'single-shot' = 'native';

export interface LlmCanvasGenerationStreamAdapterOptions {
  client: LlmChatClient;
  /** Optional provider hints surfaced inside the system message. */
  modelHint?: string;
}

/**
 * Structural streaming extension observed on the canonical runtime client
 * (LlmRuntimeService.streamChat). Optional so every plain LlmChatClient
 * remains assignable; presence is verified at runtime before use and the
 * yielded events are treated as UNTRUSTED.
 */
interface CanvasChatStreamClient {
  streamChat?: (messages: readonly LlmChatMessage[]) => AsyncIterable<unknown>;
}

/** Structural read of an untrusted stream event. */
interface CanvasStreamLikeEvent {
  type?: unknown;
  delta?: unknown;
  accumulated?: unknown;
  response?: { content?: unknown } | null;
}

export class LlmCanvasGenerationStreamAdapter implements ICanvasGenerationStreamPort {
  private readonly client: LlmChatClient;
  private readonly modelHint: string | undefined;

  constructor(options: LlmCanvasGenerationStreamAdapterOptions) {
    this.client = options.client;
    this.modelHint = options.modelHint;
  }

  public async *streamGeneration(
    request: CanvasGenerationRequest,
  ): AsyncIterable<CanvasGenerationStreamEvent> {
    const messages = this.buildMessages(request);
    try {
      const streamChat = this.resolveStreamChat();
      if (streamChat !== null) {
        yield* this.streamNative(messages, streamChat);
      } else {
        yield* this.streamSingleShot(messages);
      }
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      yield { type: 'error', message: `canvas generation stream failed: ${reason}` };
    }
  }

  /**
   * Feature-detects the native streaming API on the injected client.
   * Returns a bound streamChat or null when only the single-shot chat port
   * is available.
   */
  private resolveStreamChat(): ((messages: readonly LlmChatMessage[]) => AsyncIterable<unknown>) | null {
    const maybeStream = this.client as LlmChatClient & CanvasChatStreamClient;
    const streamChat = maybeStream.streamChat;
    if (typeof streamChat !== 'function') {
      return null;
    }
    return (messages: readonly LlmChatMessage[]): AsyncIterable<unknown> =>
      streamChat.call(maybeStream, messages);
  }

  /**
   * Native path: forwards every real delta as a chunk event. The terminal
   * 'done' stream event carries the authoritative completion content; when
   * the provider produced no deltas (runtime fell back internally to a
   * single-shot provider), the full text is delivered as ONE honest chunk —
   * no fabricated pacing.
   */
  private async *streamNative(
    messages: readonly LlmChatMessage[],
    streamChat: (messages: readonly LlmChatMessage[]) => AsyncIterable<unknown>,
  ): AsyncIterable<CanvasGenerationStreamEvent> {
    let streamedText = '';
    let latestAccumulated = '';
    let finalText: string | null = null;

    for await (const rawEvent of streamChat(messages)) {
      const event = rawEvent as CanvasStreamLikeEvent;
      if (typeof event.delta === 'string' && event.delta.length > 0) {
        streamedText += event.delta;
        yield { type: 'chunk', text: event.delta };
      }
      if (typeof event.accumulated === 'string') {
        latestAccumulated = event.accumulated;
      }
      if (event.type === 'done') {
        const content =
          event.response && typeof event.response.content === 'string'
            ? event.response.content
            : null;
        finalText =
          content !== null && content.length > 0
            ? content
            : latestAccumulated.length > 0
              ? latestAccumulated
              : streamedText;
        break;
      }
    }

    if (finalText === null) {
      finalText = latestAccumulated.length > 0 ? latestAccumulated : streamedText;
    }
    if (streamedText.length === 0 && finalText !== null && finalText.length > 0) {
      yield { type: 'chunk', text: finalText };
    }
    yield {
      type: 'done',
      document:
        finalText !== null && finalText.length > 0 ? parsePartialCanvasDocument(finalText) : null,
    };
  }

  /**
   * Single-shot path for clients without a streaming API: the existing
   * single-shot completion is delivered as ONE chunk event with the full
   * text, followed by the finish-parse done event.
   */
  private async *streamSingleShot(
    messages: readonly LlmChatMessage[],
  ): AsyncIterable<CanvasGenerationStreamEvent> {
    const completion = await this.client.chat(messages);
    const content = completion?.content ?? null;
    const finalText = typeof content === 'string' ? content : null;
    if (finalText !== null && finalText.length > 0) {
      yield { type: 'chunk', text: finalText };
    }
    yield {
      type: 'done',
      document:
        finalText !== null && finalText.length > 0 ? parsePartialCanvasDocument(finalText) : null,
    };
  }

  /**
   * Mirrors LlmCanvasGenerationAdapter.buildMessages: strict pure-JSON
   * system contract + strict output-language requirement (G4), failedNodes
   * regeneration injection (G9.2), optional model hint and the serialized
   * user context.
   */
  private buildMessages(request: CanvasGenerationRequest): LlmChatMessage[] {
    const systemLines = [SYSTEM_INSTRUCTION, buildLanguageInstruction(resolveOutputLanguage(request.context))];

    const failedNodes = request.context?.failedNodes;
    if (Array.isArray(failedNodes) && failedNodes.length > 0) {
      const failureList = failedNodes
        .map((f) => `- ${String((f as { id?: unknown }).id ?? 'unknown')}: ${String((f as { reason?: unknown }).reason ?? 'unknown')}`)
        .join('\n');
      systemLines.push(
        'IMPORTANT: The following nodes failed generation in a previous attempt and are currently placeholder diagnostic cards.',
        'Generate proper replacements for them in this attempt:',
        failureList,
      );
    }

    if (this.modelHint) {
      systemLines.push(`Target model hint: ${this.modelHint}.`);
    }
    const contextBlock =
      request.context !== undefined && Object.keys(request.context).length > 0
        ? `\nContext (JSON): ${JSON.stringify(request.context)}`
        : '';
    return [
      { role: 'system', content: systemLines.join('\n') },
      { role: 'user', content: `${request.prompt}${contextBlock}` },
    ];
  }
}

/** Wire contract: strict structured-output instructions demanding PURE JSON. */
const SYSTEM_INSTRUCTION = [
  'You are a canvas layout generator. Respond with PURE JSON only:',
  'no markdown fences, no commentary, no explanations — a single JSON object.',
  'Shape: { "schemaVersion": "1.0.0", "canvasId": string, "title": string, "nodes": CanvasNode[] }.',
  'Node families (discriminated by "type"):',
  'container { id, type: "container", title?, layout: "grid"|"stack"|"columns", children: CanvasNode[] }',
  'card { id, type: "card", title, body }',
  'metric { id, type: "metric", label, value, unit?, trend?: "up"|"down"|"flat", delta? }',
  'flow { id, type: "flow", title, steps: [{ label, status?: "pending"|"active"|"done"|"failed" }] }',
  'ticker { id, type: "ticker", items: [{ label, value }] }',
  'Rules: ids unique across the document; containers may nest other nodes; reject unsupported node types.',
].join('\n');

/** G4: strict output-language requirement (human-readable node text). */
function buildLanguageInstruction(language: string): string {
  return [
    `LANGUAGE REQUIREMENT (STRICT): every human-readable text you emit — titles, body texts,`,
    `labels, values, deltas, flow steps and ticker items — MUST be written in "${language}".`,
    'Do not mix languages. Do not default to any other language.',
  ].join(' ');
}

/** G4: resolves the output language from the (possibly enriched) context. */
function resolveOutputLanguage(context?: Record<string, unknown>): string {
  const raw = context?.outputLanguage;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : 'pt-BR';
}

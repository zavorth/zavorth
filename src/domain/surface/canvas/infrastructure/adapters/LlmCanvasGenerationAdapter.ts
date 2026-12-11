/**
 * LlmCanvasGenerationAdapter — Marco G2 concrete adapter implementing
 * ICanvasGenerationProviderPort on top of the monorepo's canonical model
 * execution client (injected structurally — every ILlmProvider-shaped client
 * with chat(messages) -> { content } satisfies the port — no SDK imports).
 *
 * Wire contract:
 * - SYSTEM message: strict structured-output instructions demanding PURE
 *   JSON (no markdown fences, no prose) shaped as the canonical document
 *   with the five node families.
 * - USER message: the user's request plus the serialized context.
 * - Response handling: tolerant JSON extraction (direct parse, then
 *   first-'{'-to-last-'}' window for fenced/prose-wrapped completions) —
 *   the extracted value stays UNTRUSTED: the G1 service owns schema
 *   validation and the defensive fallback.
 * - Transport failures (client throw, empty completion, no JSON) propagate
 *   as CanvasGenerationTransportError so the G1 service's defensive
 *   fallback engages.
 */

import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../domain/ICanvasGenerationProviderPort.js';
import { logger } from '../../../../../logger.js';

/** Structural chat port satisfied by the canonical ILlmProvider. */
export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
}

export interface LlmChatCompletion {
  content: string | null;
}

export interface LlmChatClient {
  chat(messages: readonly LlmChatMessage[]): Promise<LlmChatCompletion>;
}

/** Transport-level failure (client throw, empty completion, missing JSON). */
export class CanvasGenerationTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CanvasGenerationTransportError';
  }
}

export interface LlmCanvasGenerationAdapterOptions {
  client: LlmChatClient;
  /** Optional provider hints surfaced inside the system message. */
  modelHint?: string;
}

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

/** G4: strict output-language requirement (human-readable node text), with an explicit-request override. */
function buildLanguageInstruction(language: string): string {
  return [
    `LANGUAGE REQUIREMENT (STRICT): every human-readable text you emit — titles, body texts,`,
    `labels, values, deltas, flow steps and ticker items — MUST be written in "${language}".`,
    `UNLESS the user prompt explicitly requests a different language — in that case, honor the language the user asked for.`,
    'Do not mix languages. Do not default to any other language.',
  ].join(' ');
}

/** G4: resolves the output language from the (possibly enriched) context. */
function resolveOutputLanguage(context?: Record<string, unknown>): string {
  const raw = context?.outputLanguage;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : 'pt';
}

export class LlmCanvasGenerationAdapter implements ICanvasGenerationProviderPort {
  private readonly client: LlmChatClient;
  private readonly modelHint: string | undefined;

  constructor(options: LlmCanvasGenerationAdapterOptions) {
    this.client = options.client;
    this.modelHint = options.modelHint;
  }

  public async generateCanvasPayload(request: CanvasGenerationRequest): Promise<unknown> {
    const messages = this.buildMessages(request);
    let completion: LlmChatCompletion;
    try {
      completion = await this.client.chat(messages);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new CanvasGenerationTransportError(`canvas generation transport failed: ${reason}`);
    }

    const content = completion?.content ?? null;
    if (content === null || content.trim().length === 0) {
      throw new CanvasGenerationTransportError('canvas generation returned an empty completion');
    }
    return this.extractJson(content);
  }

  /** System: strict pure-JSON contract + output language. User: request + serialized context. */
  private buildMessages(request: CanvasGenerationRequest): LlmChatMessage[] {
    const languageInstruction = buildLanguageInstruction(resolveOutputLanguage(request.context));
    const systemLines = [SYSTEM_INSTRUCTION, languageInstruction];

    // G9.2: inject failedNodes for targeted regeneration.
    const failedNodes = request.context?.failedNodes;
    if (Array.isArray(failedNodes) && failedNodes.length > 0) {
      const failureList = failedNodes
        .map((f) => `- ${String((f as { id?: unknown }).id ?? 'unknown')}: ${String((f as { reason?: unknown }).reason ?? 'unknown')}`)
        .join('\n');
      systemLines.push(
        `IMPORTANT: The following nodes failed generation in a previous attempt and are currently placeholder diagnostic cards.`,
        `Generate proper replacements for them in this attempt:`,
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

  /**
   * Tolerant JSON extraction: direct parse first; then the widest
   * first-'{'-to-last-'}' window (covers fenced and prose-wrapped JSON).
   * Unrecoverable payloads throw as transport errors.
   */
  private extractJson(content: string): unknown {
    const trimmed = content.trim();
    try {
      return JSON.parse(trimmed);
    } catch (error) { logger.debug('fall through to the window extraction', error); }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch (error) { logger.debug('fall through', error); }
    }
    throw new CanvasGenerationTransportError(
      'canvas generation completion did not contain a parseable JSON payload',
    );
  }
}

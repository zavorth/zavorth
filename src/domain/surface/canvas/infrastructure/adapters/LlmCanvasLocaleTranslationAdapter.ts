/**
 * LlmCanvasLocaleTranslationAdapter — concrete adapter implementing
 * ICanvasLocaleTranslationPort on top of the monorepo's canonical model
 * execution client. Reuses the structural LlmChatClient port introduced
 * by LlmCanvasGenerationAdapter — every ILlmProvider-shaped client with
 * chat(messages) -> { content } satisfies it — no SDK imports, no
 * duplicated client types.
 *
 * Wire contract:
 * - SYSTEM message: strict translation contract — translate every given
 *   UI value into the target BCP-47 locale, preserve placeholders and
 *   interpolation tokens, respond with a STRICT JSON object mapping
 *   key -> translated string, no prose.
 * - USER message: the JSON of { targetLocale, entries }.
 * - Response handling: prefer the first fenced code block when present,
 *   else the raw completion; tolerant JSON extraction (direct parse,
 *   then first-'{'-to-last-'}' window); the payload stays UNTRUSTED —
 *   every requested key must be present and non-empty, otherwise the
 *   outcome resolves as { status: 'error', message } — the adapter
 *   NEVER throws (the dynamic locale service owns the EN fallback).
 */

import type {
  CanvasLocaleTranslationRequest,
  CanvasLocaleTranslationResult,
  ICanvasLocaleTranslationPort,
} from '../../application/services/CanvasDynamicLocaleService.js';
import type {
  LlmChatClient,
  LlmChatCompletion,
  LlmChatMessage,
} from './LlmCanvasGenerationAdapter.js';
import { logger } from '../../../../../logger.js';

const SYSTEM_INSTRUCTION = [
  'You are a locale translation engine for a canvas UI string catalog.',
  'Translate every given UI string value into the target BCP-47 locale.',
  'Preserve placeholders and interpolation tokens exactly as given; translate only the surrounding text.',
  'Keep translations natural for a software UI: concise, no surrounding quotes, no HTML markup.',
  'Respond with a STRICT JSON object mapping every requested key to its translated string:',
  'no markdown fences required, no prose, no explanations — a single JSON object.',
].join('\n');

export interface LlmCanvasLocaleTranslationAdapterOptions {
  client: LlmChatClient;
  /** Optional provider hint surfaced inside the system message. */
  modelHint?: string;
}

export class LlmCanvasLocaleTranslationAdapter implements ICanvasLocaleTranslationPort {
  private readonly client: LlmChatClient;
  private readonly modelHint: string | undefined;

  constructor(options: LlmCanvasLocaleTranslationAdapterOptions) {
    this.client = options.client;
    this.modelHint = options.modelHint;
  }

  public async translate(
    request: CanvasLocaleTranslationRequest,
  ): Promise<CanvasLocaleTranslationResult> {
    let completion: LlmChatCompletion;
    try {
      completion = await this.client.chat(this.buildMessages(request));
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return { status: 'error', message: `locale translation transport failed: ${reason}` };
    }
    try {
      const content = completion?.content ?? null;
      if (content === null || content.trim().length === 0) {
        return { status: 'error', message: 'locale translation returned an empty completion' };
      }
      return toTranslationResult(parseJsonObject(extractJsonCandidate(content)), request);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return { status: 'error', message: `locale translation failed: ${reason}` };
    }
  }

  /** System: strict translation contract. User: the JSON request payload. */
  private buildMessages(request: CanvasLocaleTranslationRequest): LlmChatMessage[] {
    const systemLines = [SYSTEM_INSTRUCTION];
    if (this.modelHint) {
      systemLines.push(`Target model hint: ${this.modelHint}.`);
    }
    return [
      { role: 'system', content: systemLines.join('\n') },
      {
        role: 'user',
        content: JSON.stringify({
          targetLocale: request.targetLocale,
          entries: request.entries,
        }),
      },
    ];
  }
}

/** Prefers the content of the first fenced code block when present; else the raw text. */
function extractJsonCandidate(content: string): string {
  const fenceMatch = /```[^\n]*\n([\s\S]*?)(?:```|$)/.exec(content);
  const fenced = fenceMatch !== null ? fenceMatch[1].trim() : '';
  return fenced.length > 0 ? fenced : content.trim();
}

/**
 * Tolerant JSON extraction: direct parse first; then the widest
 * first-'{'-to-last-'}' window (covers prose-wrapped objects). Returns
 * null when the completion holds no parseable JSON object.
 */
function parseJsonObject(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch (error) { logger.debug('fall through to the window extraction', error); }
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(content.slice(start, end + 1));
    } catch (error) { logger.debug('fall through', error); }
  }
  return null;
}

/** Validates the parsed payload: every requested key present, non-empty, string-valued. */
function toTranslationResult(
  parsed: unknown,
  request: CanvasLocaleTranslationRequest,
): CanvasLocaleTranslationResult {
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      status: 'error',
      message: 'locale translation completion did not contain a JSON object',
    };
  }
  const record = parsed as Record<string, unknown>;
  const translations: Record<string, string> = {};
  for (const entry of request.entries) {
    const value = record[entry.key];
    if (typeof value !== 'string' || value.trim().length === 0) {
      return {
        status: 'error',
        message: `locale translation is missing a usable value for key "${entry.key}"`,
      };
    }
    translations[entry.key] = value;
  }
  return { status: 'ready', translations };
}

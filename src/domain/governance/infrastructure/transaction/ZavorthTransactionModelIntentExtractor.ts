import type { AgentLLMRuntime } from '../../../execution/infrastructure/agent/AgentLLMRuntime.js';
import { logger } from '../../../../logger.js';

export type ZavorthTransactionIntentExtraction = {
  readonly kind?: string;
  readonly actionKind?: string;
  readonly targetKind?: string;
  readonly targetLabel?: string;
  readonly destination?: string;
  readonly amount?: number;
  readonly currency?: string;
};

export type ZavorthTransactionModelIntentExtractorOptions = {
  /** Optional model pin; falls back to ZAVORTH_APPROVAL_SEMANTIC_MODEL, then the first available model. */
  readonly model?: string;
  readonly maxTokens?: number;
};

function extractStructuredFields(raw: string): ZavorthTransactionIntentExtraction {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return {};
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    const result: {
      kind?: string;
      actionKind?: string;
      targetKind?: string;
      targetLabel?: string;
      destination?: string;
      amount?: number;
      currency?: string;
    } = {};
    if (typeof parsed.kind === 'string' && parsed.kind) result.kind = parsed.kind;
    if (typeof parsed.actionKind === 'string' && parsed.actionKind) result.actionKind = parsed.actionKind;
    if (typeof parsed.targetKind === 'string' && parsed.targetKind) result.targetKind = parsed.targetKind;
    if (typeof parsed.targetLabel === 'string' && parsed.targetLabel) result.targetLabel = parsed.targetLabel;
    if (typeof parsed.destination === 'string' && parsed.destination) result.destination = parsed.destination;
    if (typeof parsed.amount === 'number' && Number.isFinite(parsed.amount) && parsed.amount > 0) {
      result.amount = parsed.amount;
    }
    if (typeof parsed.currency === 'string' && parsed.currency) result.currency = parsed.currency;
    return result;
  } catch {
    return {};
  }
}

/**
 * Model-driven structured intent extraction (circuit elo 2): fills the
 * JIT request's model-inferred fields (kind, action, target, destination,
 * amount, currency) from natural language via structured output. The plane
 * never parses text itself — the LLM is the parser. Fail-soft: malformed
 * model output yields an empty extraction and the pipeline proceeds on the
 * fields the caller already provided.
 */
export class ZavorthTransactionModelIntentExtractor {
  private readonly modelPin: string | null;
  private readonly maxTokens: number;

  public constructor(
    private readonly llmRuntime: AgentLLMRuntime,
    options: ZavorthTransactionModelIntentExtractorOptions = {},
  ) {
    this.modelPin = options.model ?? null;
    this.maxTokens = options.maxTokens ?? 384;
  }

  public async extract(text: string, locale?: string): Promise<ZavorthTransactionIntentExtraction> {
    const trimmed = text.trim();
    if (!trimmed) return {};

    const systemPrompt = [
      'You are the intent extractor of a governed transaction plane.',
      'Extract the transaction parameters from the user message below.',
      'Reply ONLY with a JSON object with these optional fields:',
      '{"kind":"transaction|subscription|trade|transfer|purchase|payment",',
      ' "actionKind":"buy|sell|transfer|pay|subscribe|cancel",',
      ' "targetKind":"product|merchant|asset|address|account|service",',
      ' "targetLabel":"what is being bought/transferred (short label)",',
      ' "destination":"where the value goes (merchant, address, account)",',
      ' "amount":positive number (no currency symbol),',
      ' "currency":"ISO code or asset symbol"}',
      'Omit any field the message does not clearly state. Never invent values.',
      'The message may be in any language — extract the semantic fields.',
    ].join('\n');

    const userPrompt = `User message: ${trimmed}`;

    try {
      const model = this.modelPin || process.env.ZAVORTH_APPROVAL_SEMANTIC_MODEL || this.llmRuntime.listAvailableModels()[0] || '';
      if (!model) {
        logger.warn('[ModelIntentExtractor] No model available; returning empty extraction.');
        return {};
      }
      const result = await this.llmRuntime.complete(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: locale ? `[locale: ${locale}] ${userPrompt}` : userPrompt },
        ],
        { model, maxTokens: this.maxTokens },
      );
      return extractStructuredFields(result.content);
    } catch (err) {
      logger.warn('[ModelIntentExtractor] Extraction failed; returning empty extraction', {
        error: err instanceof Error ? err.message : String(err),
      });
      return {};
    }
  }
}

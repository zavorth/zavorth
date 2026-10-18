import type { AgentLLMRuntime } from '../../../execution/infrastructure/agent/AgentLLMRuntime.js';
import type {
  ZavorthTransactionConsentResolution,
  ZavorthTransactionConsentResolverPort,
} from '../../../../contracts/transaction/ZavorthTransactionJustInTimeContract.js';
import { logger } from '../../../../logger.js';

export type ZavorthTransactionModelConsentResolverOptions = {
  /** Optional model pin; falls back to ZAVORTH_APPROVAL_SEMANTIC_MODEL, then the first available model. */
  readonly model?: string;
  readonly maxTokens?: number;
};

type ConsentVerdict = {
  choice: 'allow' | 'deny' | 'ambiguous';
  confidence: number;
  reason?: string;
};

function extractJsonBlock(raw: string): ConsentVerdict | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<ConsentVerdict>;
    if (parsed.choice !== 'allow' && parsed.choice !== 'deny' && parsed.choice !== 'ambiguous') {
      return null;
    }
    const confidence = typeof parsed.confidence === 'number' && parsed.confidence >= 0 && parsed.confidence <= 1
      ? parsed.confidence
      : 0;
    return {
      choice: parsed.choice,
      confidence,
      reason: typeof parsed.reason === 'string' ? parsed.reason : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Model-driven consent resolver (circuit closure): the LLM interprets the
 * user's natural-language confirmation in any language — slang, irony and
 * negation are cognitive decisions, never regex. Ambiguous text fails
 * closed (resolved: false) so the plane asks for clarification instead of
 * guessing. The approval window itself stays deterministic (harness = armor,
 * LLM = pilot).
 */
export class ZavorthTransactionModelConsentResolver implements ZavorthTransactionConsentResolverPort {
  private readonly modelPin: string | null;
  private readonly maxTokens: number;

  public constructor(
    private readonly llmRuntime: AgentLLMRuntime,
    options: ZavorthTransactionModelConsentResolverOptions = {},
  ) {
    this.modelPin = options.model ?? null;
    this.maxTokens = options.maxTokens ?? 256;
  }

  public async resolveConsent(input: {
    readonly text: string;
    readonly locale?: string;
    readonly decisionSummary: {
      readonly actionLabel?: string;
      readonly destination?: string | null;
      readonly amountLabel?: string;
      readonly connectorName?: string;
      readonly mode?: 'live' | 'paper';
      readonly firstRealExecution?: boolean;
      readonly risks?: readonly string[];
    };
  }): Promise<ZavorthTransactionConsentResolution> {
    const decisionSummary = input.decisionSummary;
    const summaryLines = [
      decisionSummary.actionLabel ? `Action: ${decisionSummary.actionLabel}` : null,
      decisionSummary.destination ? `Destination: ${decisionSummary.destination}` : null,
      decisionSummary.amountLabel ? `Amount: ${decisionSummary.amountLabel}` : null,
      decisionSummary.connectorName ? `Connector: ${decisionSummary.connectorName}` : null,
      decisionSummary.mode ? `Execution mode: ${decisionSummary.mode}` : null,
      decisionSummary.firstRealExecution ? 'This is the FIRST real execution of this connector.' : null,
      decisionSummary.risks?.length ? `Risks: ${decisionSummary.risks.join('; ')}` : null,
    ].filter(Boolean);

    const systemPrompt = [
      'You are the consent classifier of a governed transaction plane.',
      'Decide whether the user message authorizes the pending transaction described below.',
      'Rules:',
      '- Reply ONLY with a JSON object: {"choice":"allow"|"deny"|"ambiguous","confidence":0-1,"reason":"short"}',
      '- "allow" requires an UNAMBIGUOUS authorization of this exact transaction (any language, slang included).',
      '- Negations, questions, irony, changed amounts/destinations or unrelated remarks are "ambiguous" or "deny".',
      '- Never guess: if the message could mean anything else, answer "ambiguous".',
      'Pending transaction:',
      ...summaryLines,
    ].join('\n');

    const userPrompt = `User message: ${input.text}`;

    try {
      const model = this.modelPin || process.env.ZAVORTH_APPROVAL_SEMANTIC_MODEL || this.llmRuntime.listAvailableModels()[0] || '';
      if (!model) {
        throw new Error('No consent model available; configure ZAVORTH_APPROVAL_SEMANTIC_MODEL or register a model.');
      }
      const result = await this.llmRuntime.complete(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: input.locale ? `[locale: ${input.locale}] ${userPrompt}` : userPrompt },
        ],
        { model, maxTokens: this.maxTokens },
      );
      const verdict = extractJsonBlock(result.content);
      if (!verdict) {
        logger.warn('[ModelConsentResolver] Unparseable model verdict; failing closed', {
          raw: result.content.slice(0, 160),
        });
        return { resolved: false, choice: 'deny', confidence: 0, reason: 'Consent model returned an unparseable verdict.' };
      }
      if (verdict.choice === 'ambiguous') {
        return {
          resolved: false,
          choice: 'deny',
          confidence: verdict.confidence,
          reason: verdict.reason ?? 'Ambiguous confirmation; the plane asks for clarification.',
        };
      }
      return {
        resolved: true,
        choice: verdict.choice,
        confidence: verdict.confidence,
        reason: verdict.reason,
      };
    } catch (err) {
      logger.warn('[ModelConsentResolver] Consent resolution failed; failing closed', {
        error: err instanceof Error ? err.message : String(err),
      });
      return { resolved: false, choice: 'deny', confidence: 0, reason: 'Consent model call failed; failing closed.' };
    }
  }
}

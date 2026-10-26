import { logger } from '../../../logger.js';
import { countTokens } from '../../../utils/tokenCounter.js';
import type {
  CompanionLlmMessage,
  CompanionLlmUsage,
  ICompanionLlmPort,
} from '../../../domain/channels/companion/contracts/CompanionVigilanceContracts.js';

/**
 * Structural response accepted from the runtime LLM service. The real runtime
 * (`LlmRuntimeService.chat`) returns `LlmResponse`, whose usage block is
 * `tokens: { input, output, cacheRead?, cacheWrite? }`. The `usage` block is a
 * tolerant extra so structural providers with other naming also fit.
 */
type RuntimeLlmChatResponse = {
  readonly content: string | null;
  /** Real runtime usage shape (`LlmResponse.tokens`). */
  readonly tokens?: {
    readonly input?: number;
    readonly output?: number;
    readonly cacheRead?: number;
    readonly cacheWrite?: number;
  };
  /** Tolerant extras for other structural providers (OpenAI-style naming). */
  readonly usage?: {
    readonly promptTokens?: number;
    readonly completionTokens?: number;
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly totalTokens?: number;
    readonly prompt_tokens?: number;
    readonly completion_tokens?: number;
  };
};

type RuntimeLlmLike = {
  chat(
    messages: ReadonlyArray<{ role: string; content: string | null }>,
  ): Promise<RuntimeLlmChatResponse>;
};

/** First usable provider-reported number, if any. A reported 0 is the
 * StdioAdapter's no-data placeholder, not a real measurement, so it counts
 * as unreported and estimation fills the gap. */
function firstReportedNumber(...candidates: readonly (number | undefined)[]): number | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Maps the runtime response onto the companion usage contract. Provider
 * numbers always win; estimation with `countTokens` only fills the sides the
 * runtime left blank — it never replaces reported values.
 */
function resolveUsage(
  response: RuntimeLlmChatResponse,
  messages: readonly CompanionLlmMessage[],
): CompanionLlmUsage {
  let promptTokens = firstReportedNumber(
    response.tokens?.input,
    response.usage?.promptTokens,
    response.usage?.prompt_tokens,
    response.usage?.inputTokens,
  );
  let completionTokens = firstReportedNumber(
    response.tokens?.output,
    response.usage?.completionTokens,
    response.usage?.completion_tokens,
    response.usage?.outputTokens,
  );

  // A reported total minus the known side is still provider data — better
  // than an estimate when only one side was reported.
  const reportedTotal = firstReportedNumber(response.usage?.totalTokens);
  if (reportedTotal !== undefined) {
    if (promptTokens === undefined && completionTokens !== undefined) {
      promptTokens = Math.max(0, reportedTotal - completionTokens);
    } else if (completionTokens === undefined && promptTokens !== undefined) {
      completionTokens = Math.max(0, reportedTotal - promptTokens);
    }
  }

  // Estimation fills only the remaining gaps.
  if (promptTokens === undefined) {
    promptTokens = messages.reduce((sum, message) => sum + countTokens(message.content), 0);
  }
  if (completionTokens === undefined) {
    completionTokens = countTokens(response.content ?? '');
  }

  return {
    promptTokens,
    completionTokens,
    cacheReadTokens: firstReportedNumber(response.tokens?.cacheRead),
    cacheWriteTokens: firstReportedNumber(response.tokens?.cacheWrite),
  };
}

/** Observer receiving the final stamped usage after each successful chat. */
export type RuntimeLlmPortAdapterOnUsage = (usage: CompanionLlmUsage) => void;

export interface RuntimeLlmPortAdapterOptions {
  /**
   * Invoked after every successful chat with the final usage (provider
   * numbers when available, estimated for gaps). Observer failures are
   * logged loudly and never propagated into the chat result.
   */
  readonly onUsage?: RuntimeLlmPortAdapterOnUsage;
}

/**
 * Wraps the runtime LLM service (or any structural provider exposing `chat`)
 * behind the companion LLM port, so the vigilance plane never depends on a
 * concrete provider. Swapping OpenAI/Anthropic/Gemini/local changes this
 * adapter and nothing else.
 *
 * Spend stamping: every chat maps provider-reported token usage onto
 * `CompanionLlmUsage` (estimating only the blank sides) and hands it to the
 * optional `onUsage` observer for the telemetry ledger.
 */
export class RuntimeLlmPortAdapter implements ICompanionLlmPort {
  private readonly llm: RuntimeLlmLike;
  private readonly onUsage: RuntimeLlmPortAdapterOnUsage | null;

  public constructor(llm: RuntimeLlmLike, options: RuntimeLlmPortAdapterOptions = {}) {
    this.llm = llm;
    this.onUsage = options.onUsage ?? null;
  }

  public async chat(
    messages: readonly CompanionLlmMessage[],
  ): Promise<{ content: string | null; usage?: CompanionLlmUsage }> {
    const runtimeMessages = messages.map((message) => ({ role: message.role, content: message.content }));
    const response = await this.llm.chat(runtimeMessages);
    const usage = resolveUsage(response, messages);
    this.notifyUsage(usage);
    return { content: response.content, usage };
  }

  /** Fail loud, never into the LLM caller: one error log per failed callback. */
  private notifyUsage(usage: CompanionLlmUsage): void {
    if (!this.onUsage) {
      return;
    }
    try {
      this.onUsage(usage);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(
        '[RuntimeLlmPortAdapter] onUsage observer failed; companion spend NOT recorded',
        {
          error: message,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
        },
      );
    }
  }
}

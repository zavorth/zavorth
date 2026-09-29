import type { TranslationProviderBridge } from './ZavorthOnDemandTranslationService.js';
import { ZavorthLlmRuntimeService } from '../ZavorthLlmRuntimeService.js';

/**
 * Provider-agnostic bridge from the on-demand localization pipeline to the
 * governed LLM runtime. Keeps catalog synthesis decoupled from any single
 * vendor: routing, fallback, and credentials stay owned by the runtime.
 */
export class ZavorthLlmTranslationBridge implements TranslationProviderBridge {
  private readonly runtime: ZavorthLlmRuntimeService;
  private readonly modelName?: string;
  private observedProviderName?: string;
  private observedModelName?: string;
  private promptCalls = 0;

  /**
   * The runtime can be injected so tests and alternative routing stacks stay
   * decoupled from the default governed LLM runtime. Provider and model stay
   * optional: when omitted the governed runtime picks its configured route.
   */
  public constructor(preferredProviderName?: string, modelName?: string, runtime?: ZavorthLlmRuntimeService) {
    this.runtime = runtime ?? new ZavorthLlmRuntimeService(preferredProviderName);
    this.modelName = modelName;
  }

  /**
   * Route facts observed on the most recent completed provider call, plus the
   * total number of prompt invocations (failed attempts included). Callers
   * report only what they observe here — never a route that did not run.
   */
  public getLastRoute(): { providerName?: string; modelName?: string; calls: number } {
    return {
      ...(this.observedProviderName ? { providerName: this.observedProviderName } : {}),
      ...(this.observedModelName ? { modelName: this.observedModelName } : {}),
      calls: this.promptCalls,
    };
  }

  public async completePrompt(prompt: string): Promise<string> {
    this.promptCalls += 1;
    this.emitPromptDebug(prompt);
    const result = await this.runtime.synthesize(
      'You are a precise localization engine. Follow the user instruction exactly and output only the requested payload.',
      prompt,
      { temperature: 0.2, ...(this.modelName ? { modelName: this.modelName } : {}) },
    );
    this.observedProviderName = result.providerName;
    this.observedModelName = result.modelName ?? undefined;
    return result.content;
  }

  /**
   * ZAVORTH_I18N_DEBUG is the only window into the real prompt: set it to any
   * truthy value and every prompt this bridge sends lands on stderr, capped
   * at 600 characters so long catalog payloads stay log-readable.
   */
  private emitPromptDebug(prompt: string): void {
    if (!process.env.ZAVORTH_I18N_DEBUG) {
      return;
    }
    const clipped = prompt.length > 600 ? `${prompt.slice(0, 600)}…[truncated]` : prompt;
    process.stderr.write(`[i18n:debug:prompt] ${clipped}\n`);
  }
}

import type { LlmRuntimeService } from '../../domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { DiscoveryTriageChat } from './BatchDiscoveryTriageService.js';

/**
 * LlmRuntimeTriageChat (Frente P — production wiring).
 *
 * Bridges the triage service's minimal chat port onto the canonical LLM
 * runtime of the house: one prompt in, one assistant text out, through
 * the same provider-chain execution loop every other surface uses. No
 * credential is needed to construct it — providers resolve late at call
 * time, so Jest injects a stub and production gets the real runtime.
 */
export class LlmRuntimeTriageChat implements DiscoveryTriageChat {
  private readonly runtime: Pick<LlmRuntimeService, 'chat'>;

  constructor(runtime: Pick<LlmRuntimeService, 'chat'>) {
    this.runtime = runtime;
  }

  public async complete(prompt: string): Promise<string> {
    const response = await this.runtime.chat([{ role: 'user', content: prompt }]);
    return response.content ?? '';
  }
}

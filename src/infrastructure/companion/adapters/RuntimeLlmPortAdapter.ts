import type {
  CompanionLlmMessage,
  ICompanionLlmPort,
} from '../../../domain/channels/companion/contracts/CompanionVigilanceContracts.js';

type RuntimeLlmLike = {
  chat(
    messages: ReadonlyArray<{ role: string; content: string | null }>,
  ): Promise<{ content: string | null }>;
};

/**
 * Wraps the runtime LLM service (or any structural provider exposing `chat`)
 * behind the companion LLM port, so the vigilance plane never depends on a
 * concrete provider. Swapping OpenAI/Anthropic/Gemini/local changes this
 * adapter and nothing else.
 */
export class RuntimeLlmPortAdapter implements ICompanionLlmPort {
  private readonly llm: RuntimeLlmLike;

  public constructor(llm: RuntimeLlmLike) {
    this.llm = llm;
  }

  public async chat(messages: readonly CompanionLlmMessage[]): Promise<{ content: string | null }> {
    const response = await this.llm.chat(messages.map((message) => ({ role: message.role, content: message.content })));
    return { content: response.content };
  }
}

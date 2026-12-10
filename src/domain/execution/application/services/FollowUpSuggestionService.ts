export interface FollowUpSuggestion {
  readonly id: string;
  readonly label: string;
  readonly prompt: string;
}

export interface FollowUpGenerationPort {
  generateSuggestions(input: {
    readonly userPrompt: string;
    readonly assistantReply: string;
    readonly maxSuggestions: number;
  }): Promise<readonly FollowUpSuggestion[]>;
}

/**
 * Generates contextual post-turn follow-up prompts through an injected LLM port,
 * degrading cleanly to empty suggestions when no LLM generator is supplied
 * (never relying on brittle hardcoded language-specific keyword rules).
 */
export class FollowUpSuggestionService {
  readonly #generator?: FollowUpGenerationPort;

  constructor(options?: { readonly generator?: FollowUpGenerationPort }) {
    this.#generator = options?.generator;
  }

  public async suggestNextTurns(input: {
    readonly userPrompt: string;
    readonly assistantReply: string;
    readonly maxSuggestions?: number;
  }): Promise<readonly FollowUpSuggestion[]> {
    const maxSuggestions = Math.max(1, Math.min(5, Math.floor(input.maxSuggestions ?? 3)));
    if (!input.assistantReply.trim() || !this.#generator) {
      return [];
    }
    try {
      const items = await this.#generator.generateSuggestions({
        userPrompt: input.userPrompt,
        assistantReply: input.assistantReply,
        maxSuggestions,
      });
      return items
        .filter((item) => item.label.trim().length > 0 && item.prompt.trim().length > 0)
        .slice(0, maxSuggestions);
    } catch {
      return [];
    }
  }
}

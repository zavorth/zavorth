export interface MoaModelParticipant {
  readonly modelId: string;
  readonly invoke: (prompt: string) => Promise<string>;
}

export interface MoaModelResponse {
  readonly modelId: string;
  readonly ok: boolean;
  readonly content: string;
  readonly latencyMs: number;
  readonly error?: string;
}

export interface MoaTurnResult {
  readonly prompt: string;
  readonly responses: readonly MoaModelResponse[];
  readonly synthesizedAnswer: string;
  readonly succeededCount: number;
  readonly failedCount: number;
}

export interface ParsedMoaCommand {
  readonly isMoa: boolean;
  readonly prompt: string;
}

/** Parses `/moa <prompt>` turn commands without mutating the persistent session model. */
export function parseMoaCommand(rawInput: string): ParsedMoaCommand {
  const trimmed = rawInput.trim();
  const match = /^\/moa(?:\s+([\s\S]+))?$/i.exec(trimmed);
  if (!match) {
    return { isMoa: false, prompt: '' };
  }
  return { isMoa: true, prompt: (match[1] ?? '').trim() };
}

/**
 * Mixture-of-Agents (`/moa`) single-turn router that queries multiple models
 * in parallel and synthesizes a unified response without switching the active
 * conversation's persistent model.
 */
export class MoaTurnRouter {
  private readonly participants: readonly MoaModelParticipant[];
  private readonly synthesizer?: (
    prompt: string,
    responses: readonly MoaModelResponse[],
  ) => Promise<string>;

  constructor(options: {
    readonly participants: readonly MoaModelParticipant[];
    readonly synthesizer?: (
      prompt: string,
      responses: readonly MoaModelResponse[],
    ) => Promise<string>;
  }) {
    this.participants = options.participants;
    this.synthesizer = options.synthesizer;
  }

  public async executeTurn(prompt: string): Promise<MoaTurnResult> {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      throw new Error('/moa requires a non-empty prompt.');
    }

    const settled = await Promise.all(
      this.participants.map(async (participant): Promise<MoaModelResponse> => {
        const start = Date.now();
        try {
          const content = await participant.invoke(cleanPrompt);
          return {
            modelId: participant.modelId,
            ok: true,
            content: content.trim(),
            latencyMs: Date.now() - start,
          };
        } catch (error: unknown) {
          return {
            modelId: participant.modelId,
            ok: false,
            content: '',
            latencyMs: Date.now() - start,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );

    const okResponses = settled.filter((r) => r.ok && r.content.length > 0);
    const synthesizedAnswer =
      this.synthesizer && okResponses.length > 0
        ? await this.synthesizer(cleanPrompt, okResponses)
        : okResponses
            .map((r) => `### ${r.modelId} (${r.latencyMs}ms)\n${r.content}`)
            .join('\n\n');

    return {
      prompt: cleanPrompt,
      responses: settled,
      synthesizedAnswer,
      succeededCount: okResponses.length,
      failedCount: settled.length - okResponses.length,
    };
  }
}

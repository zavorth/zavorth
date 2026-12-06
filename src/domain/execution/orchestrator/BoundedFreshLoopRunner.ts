export interface FreshLoopIterationInput {
  readonly iteration: number;
  readonly goal: string;
  readonly previousHandoff: string | null;
}

export interface FreshLoopIterationOutcome {
  readonly done: boolean;
  readonly handoffSummary: string;
  readonly artifacts?: readonly string[];
}

export type FreshLoopStepExecutor = (
  input: FreshLoopIterationInput,
) => Promise<FreshLoopIterationOutcome>;

export interface FreshLoopOptions {
  readonly goal: string;
  readonly maxIterations: number;
  readonly maxHandoffChars?: number;
  readonly executeStep: FreshLoopStepExecutor;
}

export interface FreshLoopRunReport {
  readonly completed: boolean;
  readonly iterationsRun: number;
  readonly finalHandoff: string;
  readonly artifacts: readonly string[];
  readonly truncatedHandoffs: number;
}

export function boundHandoffText(raw: string, maxChars: number): {
  readonly text: string;
  readonly truncated: boolean;
} {
  const clean = raw.trim();
  if (clean.length <= maxChars) {
    return { text: clean, truncated: false };
  }
  const suffix = '\n[handoff truncated to budget]';
  const headLen = Math.max(0, maxChars - suffix.length);
  return {
    text: clean.slice(0, headLen).trimEnd() + suffix,
    truncated: true,
  };
}

/**
 * Runs long multi-step goals across bounded, clean-context ("fresh agent")
 * iterations, passing only a character-bounded structured handoff forward.
 */
export class BoundedFreshLoopRunner {
  public async run(options: FreshLoopOptions): Promise<FreshLoopRunReport> {
    const maxHandoffChars = options.maxHandoffChars ?? 1600;
    const maxIterations = Math.max(1, options.maxIterations);
    let currentHandoff: string | null = null;
    let truncatedHandoffs = 0;
    const collectedArtifacts = new Set<string>();

    for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
      const outcome = await options.executeStep({
        iteration,
        goal: options.goal,
        previousHandoff: currentHandoff,
      });

      for (const artifact of outcome.artifacts ?? []) {
        collectedArtifacts.add(artifact);
      }

      const bounded = boundHandoffText(outcome.handoffSummary, maxHandoffChars);
      if (bounded.truncated) {
        truncatedHandoffs += 1;
      }
      currentHandoff = bounded.text;

      if (outcome.done) {
        return {
          completed: true,
          iterationsRun: iteration,
          finalHandoff: currentHandoff,
          artifacts: [...collectedArtifacts],
          truncatedHandoffs,
        };
      }
    }

    return {
      completed: false,
      iterationsRun: maxIterations,
      finalHandoff: currentHandoff ?? '',
      artifacts: [...collectedArtifacts],
      truncatedHandoffs,
    };
  }
}

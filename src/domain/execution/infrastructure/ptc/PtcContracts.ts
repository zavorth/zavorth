/** Public PTC execution contracts shared by the v1 facade and the v2 evaluator. */

export type PtcToolExecutor = (
  toolName: string,
  args: Record<string, unknown>,
) => Promise<string>;

export interface PtcStepOutcome {
  readonly id: string;
  readonly tool: string;
  readonly ok: boolean;
  readonly result?: string;
  readonly error?: string;
  readonly durationMs: number;
}

export interface PtcRunResult {
  readonly ok: boolean;
  readonly runId: string;
  readonly steps: readonly PtcStepOutcome[];
  /**
   * Index where the run stopped: the failed tool attempt, or the next tool
   * attempt position when a structural failure occurred first.
   */
  readonly stoppedAtStepIndex: number | null;
  readonly error?: string;
}

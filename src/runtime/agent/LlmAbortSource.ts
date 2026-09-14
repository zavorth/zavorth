export type LlmAbortAttribution = {
  /** Live-steering interrupts already issued on this call chain. */
  readonly steeringInterrupts?: number;
  /** Whether the caller-provided signal (voice barge-in, caller cancel) is aborted. */
  readonly externalSignalAborted?: boolean;
};

/**
 * Single source for abort attribution across the agent runtime: names the
 * origin of an aborted LLM call so operators can tell a live-steering
 * interrupt apart from an external cancel and from a provider-side abort
 * (e.g. request timeout). Non-abort errors pass through untouched with their
 * original identity preserved.
 */
export function withLlmAbortSource(error: unknown, context: LlmAbortAttribution = {}): Error {
  if (!(error instanceof Error) || error.name !== 'AbortError') {
    return error instanceof Error ? error : new Error(String(error ?? 'Unknown LLM error'));
  }
  const source = (context.steeringInterrupts ?? 0) > 0
    ? 'live-steering'
    : context.externalSignalAborted
      ? 'external-signal (voice barge-in or caller cancel)'
      : 'unknown (provider or transport aborted the request, e.g. request timeout)';
  // Identity preserved: downstream classifiers match on name === 'AbortError'.
  const attributed = new Error(`LLM call aborted (source: ${source}). Original: ${error.message}`, { cause: error });
  attributed.name = 'AbortError';
  return attributed;
}

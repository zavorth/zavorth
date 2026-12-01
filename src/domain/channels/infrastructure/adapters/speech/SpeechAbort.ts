export interface LinkedSpeechAbort {
  readonly signal: AbortSignal;
  readonly timedOut: () => boolean;
  readonly dispose: () => void;
}

export function linkSpeechAbort(
  parent: AbortSignal | undefined,
  timeoutMs: number,
): LinkedSpeechAbort {
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort(speechAbortReason(parent, 'Speech request aborted.'));
  if (parent?.aborted) abort();
  else parent?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Speech request timed out after ${timeoutMs}ms.`));
  }, timeoutMs);
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', abort);
    },
  };
}

export function speechAbortReason(signal: AbortSignal | undefined, fallback: string): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  if (typeof signal?.reason === 'string' && signal.reason.trim()) return new Error(signal.reason);
  return new Error(fallback);
}

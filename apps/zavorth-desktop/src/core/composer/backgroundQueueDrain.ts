/**
 * Deterministic helper for draining queued composer prompts in background
 * as soon as the active session turn returns to idle.
 */

export interface QueuedPromptEntry {
  readonly id: string;
  readonly sessionId: string;
  readonly text: string;
}

export async function drainNextQueuedPrompt<T extends QueuedPromptEntry>(input: {
  readonly activeSessionId: string | null;
  readonly isBusy: boolean;
  readonly queue: readonly T[];
  readonly dequeue: (id: string) => void;
  readonly dispatch: (entry: T) => Promise<void> | void;
}): Promise<T | null> {
  if (!input.activeSessionId || input.isBusy) {
    return null;
  }

  const next = input.queue.find(
    (entry) => entry.sessionId === input.activeSessionId && entry.text.trim().length > 0,
  );
  if (!next) {
    return null;
  }

  input.dequeue(next.id);
  await input.dispatch(next);
  return next;
}

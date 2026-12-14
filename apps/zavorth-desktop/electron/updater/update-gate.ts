/**
 * Pure, dependency-injected gate that parks startup while an in-app update
 * is running.
 *
 * Two independent signals mean "an update owns the tree right now": the
 * on-disk marker (written by the updater, and by the desktop just before
 * hand-off) and the in-process in-flight flag held for the whole apply
 * critical section. The marker alone is not enough: apply kills/respawns
 * backends before the marker exists, and a marker-only gate would let a
 * reconnect respawn a backend inside the update's own critical section.
 * On the success path the marker is written BEFORE the flag clears, so
 * there is no instant where both signals are false mid-update.
 */

export type UpdateGateReason = 'marker' | 'update-in-flight' | null;

export interface UpdateGateDeps {
  /** True when a live on-disk update marker exists. */
  readonly hasLiveMarker: () => boolean;
  /** True while this process is inside the apply critical section. */
  readonly isUpdateInFlight: () => boolean;
}

/** Why the gate is closed right now, or null when it is open. */
export function updateGateReason(deps: UpdateGateDeps): UpdateGateReason {
  if (deps.hasLiveMarker()) {
    return 'marker';
  }

  if (deps.isUpdateInFlight()) {
    return 'update-in-flight';
  }

  return null;
}

export type UpdateClearanceOutcome = 'clear' | 'finished' | 'timeout' | 'cancelled';

export interface WaitForUpdateClearanceOptions {
  readonly signal?: AbortSignal;
  readonly isCancelled?: () => boolean;
  readonly timeoutMs: number;
  readonly pollMs: number;
  /** Invoked once per poll while parked (boot progress / logging). */
  readonly onWaitTick?: (reason: Exclude<UpdateGateReason, null>) => void | Promise<void>;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

function abortableSleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * Park until no update signal remains, or the deadline passes.
 *
 * Returns 'clear' when the gate was already open, 'finished' when it
 * opened during the wait, and 'timeout' when the deadline expired with
 * the gate still closed (callers proceed anyway — a wedged updater must
 * not brick the app forever).
 */
export async function waitForUpdateClearance(
  deps: UpdateGateDeps,
  options: WaitForUpdateClearanceOptions,
): Promise<UpdateClearanceOutcome> {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => abortableSleep(ms, options.signal));
  const isCancelled = (): boolean => Boolean(options.signal?.aborted || options.isCancelled?.());

  if (isCancelled()) {
    return 'cancelled';
  }

  let reason = updateGateReason(deps);

  if (!reason) {
    return 'clear';
  }

  const deadline = now() + options.timeoutMs;

  while (reason && now() < deadline) {
    if (isCancelled()) {
      return 'cancelled';
    }

    if (options.onWaitTick) {
      await options.onWaitTick(reason);
    }

    if (isCancelled()) {
      return 'cancelled';
    }

    await sleep(options.pollMs);

    if (isCancelled()) {
      return 'cancelled';
    }

    reason = updateGateReason(deps);
  }

  return reason ? 'timeout' : 'finished';
}

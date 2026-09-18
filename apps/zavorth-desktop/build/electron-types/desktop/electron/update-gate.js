'use strict';
/** Why the gate is closed right now, or null when it is open. */
export function updateGateReason(deps) {
    if (deps.hasLiveMarker()) {
        return 'marker';
    }
    if (deps.isUpdateInFlight()) {
        return 'update-in-flight';
    }
    return null;
}
/**
 * Park until no update signal remains, or the deadline passes.
 *
 * Returns 'clear' when the gate was already open (no wait happened),
 * 'finished' when it opened during the wait, and 'timeout' when the deadline
 * expired with the gate still closed (callers proceed anyway — matching the
 * long-standing marker-gate behavior, since a wedged updater must not brick
 * the app forever).
 */
export async function waitForUpdateClearance(deps, options) {
    const now = options.now || Date.now;
    const sleep = options.sleep || (ms => new Promise(r => setTimeout(r, ms)));
    let reason = updateGateReason(deps);
    if (!reason) {
        return 'clear';
    }
    const deadline = now() + options.timeoutMs;
    while (reason && now() < deadline) {
        if (options.onWaitTick) {
            await options.onWaitTick(reason);
        }
        await sleep(options.pollMs);
        reason = updateGateReason(deps);
    }
    return reason ? 'timeout' : 'finished';
}

/**
 * Repair-loop guard for the desktop bootstrap.
 *
 * Why this exists
 * ───────────────
 * Hermes desktop can request a "repair" of its bundled backend when the
 * renderer observes a transient backend failure (see issue #74874). The
 * classic failure fingerprint:
 *
 *   1. Backend Python process hits a transient GIL stall (e.g. heavy
 *      import, MCP discovery, a long-running agent turn).
 *   2. The renderer's WebSocket can't deliver the `gateway.ready` frame
 *      in time and treats the socket as dead.
 *   3. Renderer calls `hermes:bootstrap:repair`.
 *   4. Bootstrap unconditionally force-reinstalls the venv, restarting
 *      the backend — which stalls again for the same reason.
 *   5. Renderer reports dead backend → another repair → infinite loop.
 *
 * The desktop should distinguish:
 *   - "the venv/install is genuinely broken" → hard reinstall is correct
 *   - "the runtime is healthy but temporarily stalled" → restart only,
 *     NOT a destructive reinstall that drops the venv
 *
 * What this module does
 * ─────────────────────
 * A pure decision helper. Given the current repair attempt count and a
 * hint about whether the live backend process still looks alive, return
 * whether the next repair should:
 *   - `hardReinstall: true`  → run the installer, recreate the venv
 *   - `hardReinstall: false` → restart the existing backend, keep the venv
 *
 * Cap on soft restarts is bounded so an actually-corrupted install still
 * eventually escalates to a hard reinstall after repeated stalls — the
 * guard prevents the *unbounded* reinstall loop, not all reinstalls.
 *
 * The module is intentionally pure (no I/O, no logging, no global state)
 * so it is unit-testable in isolation. Wiring into `main.ts` lives there.
 */
/**
 * Decide the next repair action.
 *
 * Decision matrix:
 *   attempt ≤ maxSoftAttempts AND alive   → soft restart (don't reinstall)
 *   attempt ≤ maxSoftAttempts AND dead    → soft restart (process exited,
 *                                            but we don't yet trust that
 *                                            the install is corrupt; restart
 *                                            once to confirm)
 *   attempt >  maxSoftAttempts            → hard reinstall (give up on the
 *                                            current install)
 *
 * "Alive" being true does NOT force a soft restart on every call: the
 * attempt counter still increments, so an actually-broken install that
 * keeps respawning a child but never announces READY still escalates
 * after `maxSoftAttempts` cycles.
 */
export function decideBootstrapRepair(input) {
    const maxSoftAttempts = input.maxSoftAttempts ?? 3;
    const attempt = Math.max(1, Math.floor(input.attempt));
    const alive = Boolean(input.primaryBackendAlive);
    if (attempt > maxSoftAttempts) {
        return {
            hardReinstall: true,
            attempt,
            reason: `repair attempt ${attempt} exceeds soft-restart budget ` + `(${maxSoftAttempts}); escalating to hard reinstall`
        };
    }
    return {
        hardReinstall: false,
        attempt,
        reason: alive
            ? `repair attempt ${attempt}/${maxSoftAttempts}: primary backend process ` +
                `still alive (likely transient stall, see #74874); restarting only, ` +
                `skipping installer`
            : `repair attempt ${attempt}/${maxSoftAttempts}: primary backend process ` +
                `has exited; restarting before escalating to reinstall`
    };
}

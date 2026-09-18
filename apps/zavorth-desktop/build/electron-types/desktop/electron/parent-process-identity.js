/**
 * Build the cross-runtime marker for Electron's own process without spawning
 * an OS helper. Electron reports milliseconds since the Unix epoch; the Python
 * watchdog converts its exact Windows FILETIME to the same representation.
 */
export function electronProcessStartMarker(pid, ownPid, creationTime) {
    if (pid !== ownPid || typeof creationTime !== 'number' || !Number.isFinite(creationTime)) {
        return null;
    }
    const milliseconds = Math.trunc(creationTime);
    if (!Number.isSafeInteger(milliseconds) || milliseconds <= 0) {
        return null;
    }
    return `winms:${milliseconds}`;
}
/** Cache a successful parent marker while allowing a transient failure to retry. */
export function createParentStartMarkerResolver(options) {
    let cached = null;
    return async () => {
        const attempt = cached ?? Promise.resolve().then(options.load);
        cached = attempt;
        try {
            return await attempt;
        }
        catch (error) {
            let shouldReport = false;
            if (cached === attempt) {
                cached = null;
                shouldReport = true;
            }
            if (shouldReport) {
                try {
                    options.onError?.(error);
                }
                catch {
                    // Diagnostics must not turn an optional identity probe into a boot gate.
                }
            }
            return null;
        }
    };
}
/**
 * Keep the watchdog's marker and nonce atomic. A failed marker probe degrades
 * to the legacy PID-only watchdog instead of preventing the backend spawn.
 */
export function parentWatchdogEnv(pid, startMarker, nonce) {
    if (!Number.isInteger(pid) || pid <= 0) {
        throw new Error('Parent watchdog requires a positive process ID.');
    }
    const env = { HERMES_PARENT_PID: String(pid) };
    env.HERMES_SPAWN = spawnTag(pid, startMarker);
    if (startMarker === null) {
        return env;
    }
    if (!startMarker || !nonce) {
        throw new Error('Parent watchdog marker and nonce must be non-empty.');
    }
    env.HERMES_PARENT_START_MARKER = startMarker;
    env.HERMES_PARENT_NONCE = nonce;
    return env;
}
/** Build the `HERMES_SPAWN` tag mirrored by hermes_cli/process_identity.py.
 *  The Desktop only ever spawns backend servers, so purpose is `serve`; the
 *  spawner create-time is derived from the same `winms:` marker the parent
 *  watchdog uses (seconds, 3 decimals), `-` when the marker probe failed. */
export function spawnTag(pid, startMarker) {
    let createPart = '-';
    if (startMarker?.startsWith('winms:')) {
        const ms = Number(startMarker.slice('winms:'.length));
        if (Number.isFinite(ms) && ms > 0) {
            createPart = (ms / 1000).toFixed(3);
        }
    }
    return `v1:-:serve:${pid}:${createPart}`;
}

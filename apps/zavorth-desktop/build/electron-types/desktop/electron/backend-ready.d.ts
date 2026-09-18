import fs from 'node:fs';
declare const DEFAULT_PORT_ANNOUNCE_TIMEOUT_MS = 90000;
declare const MIN_PORT_ANNOUNCE_TIMEOUT_MS = 45000;
/**
 * Resolve the port-announcement deadline. Honors the
 * HERMES_DESKTOP_PORT_ANNOUNCE_TIMEOUT_MS env override (for users on slow
 * disks / aggressive AV who need an even longer cold-start window), clamped
 * to a sane floor so a bad value can't make boot flakier than the default.
 */
declare function resolvePortAnnounceTimeoutMs(env?: NodeJS.ProcessEnv): number;
/**
 * Watch a child process's stdout for the `HERMES_(BACKEND|DASHBOARD)_READY
 * port=<N>` line that web_server.py prints after uvicorn binds its socket.
 *
 * Returns the parsed port. Rejects if:
 *   - the child exits before emitting the line
 *   - the child emits an `error` event
 *   - no line arrives within the timeout
 *
 * The default timeout is cold-start tolerant (see
 * DEFAULT_PORT_ANNOUNCE_TIMEOUT_MS) because the clock starts before the
 * backend has even bound its port. Pass an explicit `timeoutMs` to override.
 *
 * A single `cleanup()` tears down every listener (data/exit/error/timeout)
 * on every terminal path — resolve, reject, or timeout — so repeated
 * backend spawns don't leak listener slots on the child.
 */
declare function waitForDashboardPort(child: any, timeoutMs?: number, describeOutputTail?: () => string, bufferedOutput?: () => string): Promise<unknown>;
declare function readDashboardReadyFile(readyFile: fs.PathOrFileDescriptor): number;
declare function waitForDashboardReadyFile(readyFile: any, child: any, timeoutMs?: number, describeOutputTail?: () => string): Promise<unknown>;
declare function waitForDashboardPortAnnouncement(child: any, options?: {
    /**
     * Returns the child's output buffered since SPAWN (the output tail's
     * accumulated text, #60323). Scanned for an already-emitted READY
     * sentinel so attaching this wait AFTER other awaits (backend claim,
     * boot-progress IPC) can never lose the announcement: flowing-mode
     * stdout never replays chunks to late listeners.
     */
    bufferedOutput?: () => string;
    /** Returns a formatted stdout/stderr tail suffix for exit errors (#93608). */
    describeOutputTail?: () => string;
    readyFile?: fs.PathOrFileDescriptor | null;
    timeoutMs?: number;
}): Promise<unknown>;
export { DEFAULT_PORT_ANNOUNCE_TIMEOUT_MS, MIN_PORT_ANNOUNCE_TIMEOUT_MS, readDashboardReadyFile, resolvePortAnnounceTimeoutMs, waitForDashboardPort, waitForDashboardPortAnnouncement, waitForDashboardReadyFile };

/**
 * venv-blocker-scan.ts
 *
 * Thin helper that runs the Python venv-blocker scan as a subprocess and
 * returns a typed result for the Desktop update preflight.
 */
import { execFile } from 'node:child_process';
declare const execFileAsync: typeof execFile.__promisify__;
export type VenvBlockerKind = 'local-preview' | 'other';
export interface VenvBlockerProcess {
    pid: number;
    name: string;
    cmdline: string;
    kind: VenvBlockerKind;
    safeToStop: boolean;
    label?: string;
    port?: number;
    createTime?: number;
}
export interface VenvBlockerScanResult {
    blocked: boolean;
    processes: VenvBlockerProcess[];
}
export type ScanOutcome = {
    kind: 'clear';
    result: VenvBlockerScanResult;
} | {
    kind: 'blocked';
    result: VenvBlockerScanResult;
} | {
    kind: 'probe-failure';
    error: string;
};
/**
 * Stop only blockers that the fresh scanner identified as Python static-file
 * preview servers. Unknown Python/Hermes processes are deliberately ignored.
 */
export declare function stopSafeVenvBlockers(updateRoot: string, result: VenvBlockerScanResult, execOverride?: typeof execFileAsync, resolvePython?: typeof resolveVenvPython): Promise<{
    stopped: number[];
    failed: number[];
}>;
/**
 * Strictly validate and parse the JSON output from the venv-blocker scan.
 * Pure function — no side effects.
 */
export declare function parseVenvBlockerScanOutput(raw: string): ScanOutcome;
/**
 * Run the venv-blocker scan subprocess.  Async so the Electron main-process
 * event loop is never blocked by the psutil process scan (tens of seconds on a
 * loaded Windows box).  Accepts optional overrides for testing (dependency
 * injection).
 */
export declare function scanVenvBlockers(updateRoot: string, execOverride?: typeof execFileAsync, resolveOverride?: typeof resolveVenvPython): Promise<ScanOutcome>;
/** Resolve the venv python path.  Returns null if the file does not exist. */
export declare function resolveVenvPython(updateRoot: string): string | null;
/**
 * Build a human-readable error message from blocker scan results.
 * Does NOT recommend --force-venv.
 */
export declare function formatBlockerMessage(result: VenvBlockerScanResult): string;
/**
 * Build a probe-failure error message.
 */
export declare function formatProbeFailedMessage(error?: string): string;
export {};

/**
 * Consume the detached update hand-off's result file (#82328 follow-up).
 *
 * scripts/desktop-update/windows.ps1 runs hidden/detached — the user never sees its
 * console. It writes HERMES_HOME/.hermes-update-result.json on every exit
 * path; the relaunched Desktop reads it exactly once on boot and surfaces
 * failures (a silent failed update looks identical to "nothing happened",
 * which is how the 2026-08-09 'closed the app then nothing' report was
 * born). Read-and-delete so a result is reported at most once; ordinary
 * results older than the freshness window are discarded unread (a stale
 * file from a crashed relaunch chain must not resurface days later).
 *
 * manual:true results are exempt from the freshness window. They are the
 * durable action-required channel — on a browserless Linux box with no
 * working notifier, the boot dialog is the FIRST and ONLY place the message
 * ever surfaces, and the user may not reopen Hermes within 30 minutes.
 * Dropping it as stale strands exactly the machine it exists to serve. It is
 * still consumed once (the file is unlinked before any age check), so it
 * cannot resurface on a later boot.
 */
export declare const HANDOFF_RESULT_MAX_AGE_MS: number;
export interface HandoffResult {
    ok: boolean;
    exitCode: number;
    /** Update succeeded but the user must act (reopen the app, reinstall the
     * GUI package, fix the sandbox helper). The consumer must SURFACE these —
     * an ok:true manual result that only gets logged never reaches the user
     * on exactly the machines where no shim/notifier could show it live. */
    manual: boolean;
    message: string;
    branch: string;
}
export declare function handoffResultPath(hermesHome: string): string;
export declare function readAndConsumeHandoffResult(hermesHome: string, { now, maxAgeMs }?: {
    now?: () => number;
    maxAgeMs?: number;
}): HandoffResult | null;

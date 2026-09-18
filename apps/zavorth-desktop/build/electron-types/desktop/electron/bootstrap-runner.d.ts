/**
 * bootstrap-runner.ts
 *
 * Drives apps/desktop's first-launch install of Hermes Agent by spawning
 * scripts/install.ps1 stage-by-stage and streaming progress events back to
 * the renderer.
 *
 * Wired from electron/main.ts:
 *   import { runBootstrap }from './bootstrap-runner'
 *   const result = await runBootstrap({
 *     installStamp,        // INSTALL_STAMP from main.ts (may be null in dev)
 *     activeRoot,          // ACTIVE_HERMES_ROOT
 *     sourceRepoRoot,      // SOURCE_REPO_ROOT (for dev install.ps1 lookup)
 *     hermesHome,          // HERMES_HOME
 *     logRoot,             // HERMES_HOME/logs
 *     emit: ev => {...}    // event sink (sender.send or similar)
 *   })
 *
 * Emits events with shape:
 *   { type: 'manifest',  stages: [{name, title, category, needs_user_input}, ...] }
 *   { type: 'stage',     name, state: 'running'|'succeeded'|'skipped'|'failed',
 *                        json?, durationMs?, error? }
 *   { type: 'log',       stage?, line, stream: 'stdout'|'stderr' } // raw line from install.ps1
 *   { type: 'complete',  marker: <written marker payload> }
 *   { type: 'failed',    stage?, error }     // bootstrap aborted
 *
 * Resolves with the same shape as the final 'complete' or 'failed' event so
 * callers can await either way.
 *
 * NOT implemented yet (deferred to Phase 1E / 1F):
 *   - User-facing retry / cancel from the renderer (event channels exist;
 *     no UI consumes them yet)
 */
declare function isPinnedCommit(commit: any): boolean;
type ExecGitFn = (args: string[], cwd: string) => string;
type ResolveHeadFn = (activeRoot: string | null | undefined) => string | null;
/**
 * Read HEAD from a managed checkout. Used after bootstrap so fallback
 * (all-zero) install stamps still produce a marker that
 * isBootstrapComplete() accepts (pinnedCommit length >= 7).
 */
declare function resolveCheckoutHead(activeRoot: string | null | undefined, opts?: {
    execGit?: ExecGitFn;
}): string | null;
/**
 * Pick the commit to store on the bootstrap-complete marker.
 * Packaged fallback stamps must NOT win (all-zero is not a real pin); after a
 * successful install the checkout's HEAD (or install.ps1's marker) does.
 */
declare function resolveMarkerPinnedCommit(installStamp: {
    commit?: string;
    branch?: string | null;
} | null | undefined, activeRoot: string | null | undefined, opts?: {
    resolveHead?: ResolveHeadFn;
}): string | null;
/**
 * Map an install stamp to the GitHub ref used to fetch install.ps1/sh.
 * Real CI/git stamps pin an immutable SHA. Non-git fallback stamps carry an
 * all-zero placeholder -- treat those as an unpinned branch ref so bootstrap
 * never asks GitHub for commit 0000000... (#50823).
 */
declare function installRefForStamp(installStamp: any): {
    ref: any;
    cacheKey: any;
    pinned: boolean;
};
declare function resolveLocalInstallScript(sourceRepoRoot: any): string;
declare function installedAgentInstallScript(hermesHome: any): string;
declare function hasExistingGitCheckout(activeRoot: any): boolean;
declare function cachedScriptPath(hermesHome: any, commit: any): string;
declare function downloadInstallScript(ref: any, destPath: any): Promise<unknown>;
declare function resolveInstallScript({ installStamp, sourceRepoRoot, hermesHome, emit, _download }: {
    installStamp: any;
    sourceRepoRoot: any;
    hermesHome: any;
    emit: any;
    _download?: typeof downloadInstallScript;
}): Promise<{
    path: string;
    source: string;
    kind: string;
    commit?: undefined;
} | {
    path: string;
    source: string;
    commit: any;
    kind: string;
}>;
declare function buildPinArgs(installStamp: any, { pinCommit }?: {
    pinCommit?: boolean;
}): any[];
declare function buildPosixPinArgs({ installStamp, activeRoot, hermesHome, pinCommit }: {
    installStamp: any;
    activeRoot: any;
    hermesHome: any;
    pinCommit?: boolean;
}): any[];
declare function parseStageResult(stdout: any): any;
declare function runBootstrap(opts: any): Promise<{
    ok: boolean;
    cancelled: boolean;
    failedStage?: undefined;
    error?: undefined;
    marker?: undefined;
} | {
    ok: boolean;
    failedStage: any;
    error: any;
    cancelled?: undefined;
    marker?: undefined;
} | {
    ok: boolean;
    marker: any;
    cancelled?: undefined;
    failedStage?: undefined;
    error?: undefined;
} | {
    ok: boolean;
    error: any;
    cancelled?: undefined;
    failedStage?: undefined;
    marker?: undefined;
}>;
export { buildPinArgs, buildPosixPinArgs, cachedScriptPath, hasExistingGitCheckout, installedAgentInstallScript, installRefForStamp, isPinnedCommit, parseStageResult, resolveCheckoutHead, resolveInstallScript, resolveLocalInstallScript, resolveMarkerPinnedCommit, runBootstrap };

/**
 * Per-window renderer lifecycle diagnostics + crash recovery.
 *
 * - `render-process-gone` with reason `crashed`/`oom` on a live window →
 *   bounded reload through one shared rolling crash-loop budget (3/60s).
 * - Other reasons (`killed`, `launch-failed`, `clean-exit`, unknown) →
 *   log only: reloading expected teardown would loop windows back open.
 * - `unresponsive` → log only.
 * - Main-frame `did-fail-load` (opt-in, primary window) → bounded reload
 *   through the same budget; `ERR_ABORTED` (-3) never reloads; budget
 *   exhausted → caller surfaces a visible error instead of a blank window.
 *
 * Reload is always deferred (setImmediate), never called inside the
 * event handler. Console-message capture is deliberately not here.
 */

export interface RendererLifecycleDetails {
  readonly reason?: string;
  readonly exitCode?: number | string;
  readonly isDestroyed?: boolean;
}

export interface RendererLifecycleEvent {
  readonly kind: string;
  readonly event: 'render-process-gone' | 'unresponsive' | 'did-fail-load';
  readonly reason?: string;
  readonly exitCode?: number | string;
  readonly isDestroyed?: boolean;
  readonly isMainFrame?: boolean;
  readonly errorCode?: number | string;
  readonly url?: string;
}

export interface ReloadPolicyDecision {
  readonly reload: boolean;
  readonly suppressedReason?: 'crash-loop' | 'expected-teardown' | 'unrecoverable-reason';
  /** Budget exhausted: show a visible error instead of staying blank. */
  readonly surfaceError?: boolean;
}

export interface FailedLoadDetails {
  readonly errorCode?: number | string;
  readonly isMainFrame?: boolean;
  readonly url?: string;
}

export interface WindowRendererLifecycleOptions {
  /** Stable label used in log lines: 'main' | 'secondary' | 'overlay' | … */
  readonly kind: string;
  readonly callbacks: {
    readonly log: (message: string) => void;
    /** Omitted → log-only mode (helper windows never reload). */
    readonly reload?: () => void;
    /** Called when the shared crash-loop budget suppresses a reload. */
    readonly onCrashLoopSuppressed?: (details?: RendererLifecycleDetails) => void;
    /** Called when a main-frame load failure exhausts the budget. */
    readonly onFailedLoadBudgetExhausted?: (details?: FailedLoadDetails) => void;
  };
  readonly reloadWindowMs?: number;
  readonly reloadMax?: number;
  /** Shared per-process reload budget. Omitted → per-window budget (tests). */
  readonly recentReloadTimesRef?: { current: number[] };
  /** Enable bounded auto-reload + visible-error surfacing for failed loads. */
  readonly reloadOnFailedLoad?: boolean;
  readonly now?: () => number;
}

/** Minimal structural surface of BrowserWindow / webContents used here.
 *  Method syntax keeps the structural check bivariant against Electron's
 *  overloaded webContents emitter. */
export interface LifecycleWindowLike {
  isDestroyed(): boolean;
  readonly webContents: {
    on(event: string, listener: (...args: never[]) => void): unknown;
    reload?(): void;
    removeListener?(event: string, listener: (...args: never[]) => void): unknown;
  };
}

const DEFAULT_RELOAD_WINDOW_MS = 60_000;
const DEFAULT_RELOAD_MAX = 3;
const RECOVERABLE_REASONS = new Set(['crashed', 'oom']);

function safeNow(now: (() => number) | undefined): number {
  return typeof now === 'function' ? now() : Date.now();
}

function isWithin(timestamp: number, now: number, windowMs: number): boolean {
  return now - timestamp < windowMs;
}

/** Drop reload timestamps outside the rolling window. Mutates + returns. */
export function pruneReloadTimes(times: number[], now: number, windowMs: number): number[] {
  return times.filter((timestamp) => isWithin(timestamp, now, windowMs));
}

/** Record a reload attempt timestamp. Mutates + returns. */
export function pushReloadTime(times: number[], now: number): number[] {
  times.push(now);
  return times;
}

/** Decide whether a render-process-gone event should reload its window. */
export function shouldReloadAfterRendererGone(details: {
  readonly reason?: string;
  readonly isDestroyed?: boolean;
  readonly recentReloadTimes: readonly number[];
  readonly reloadWindowMs?: number;
  readonly reloadMax?: number;
  readonly now?: () => number;
}): ReloadPolicyDecision {
  if (details.isDestroyed) {
    return { reload: false, suppressedReason: 'expected-teardown' };
  }

  if (!RECOVERABLE_REASONS.has(String(details.reason || ''))) {
    return { reload: false, suppressedReason: 'unrecoverable-reason' };
  }

  const windowMs = details.reloadWindowMs ?? DEFAULT_RELOAD_WINDOW_MS;
  const max = details.reloadMax ?? DEFAULT_RELOAD_MAX;
  const recent = pruneReloadTimes([...details.recentReloadTimes], safeNow(details.now), windowMs);

  if (recent.length >= max) {
    return { reload: false, suppressedReason: 'crash-loop' };
  }

  return { reload: true };
}

/** Decide whether a main-frame `did-fail-load` should reload its window. */
export function shouldReloadAfterFailedLoad(details: {
  readonly errorCode?: number | string;
  readonly isMainFrame?: boolean;
  readonly recentReloadTimes: readonly number[];
  readonly reloadWindowMs?: number;
  readonly reloadMax?: number;
  readonly now?: () => number;
}): ReloadPolicyDecision {
  if (details.isMainFrame !== true) {
    return { reload: false, suppressedReason: 'unrecoverable-reason' };
  }

  // -3 = ERR_ABORTED: the load was superseded. Never a reload reason.
  if (String(details.errorCode) === '-3') {
    return { reload: false, suppressedReason: 'expected-teardown' };
  }

  const windowMs = details.reloadWindowMs ?? DEFAULT_RELOAD_WINDOW_MS;
  const max = details.reloadMax ?? DEFAULT_RELOAD_MAX;
  const recent = pruneReloadTimes([...details.recentReloadTimes], safeNow(details.now), windowMs);

  if (recent.length >= max) {
    return { reload: false, suppressedReason: 'crash-loop', surfaceError: true };
  }

  return { reload: true };
}

/** One log line per renderer lifecycle event. */
export function describeRendererLifecycleEvent(event: RendererLifecycleEvent): string {
  const kind = String(event.kind || '?');

  if (event.event === 'unresponsive') {
    return `[renderer:${kind}] webContents became unresponsive`;
  }

  if (event.event === 'did-fail-load') {
    const code = event.errorCode === undefined ? '?' : String(event.errorCode);
    const url = String(event.url || '?');
    return `[renderer:${kind}] did-fail-load code=${code} url=${url}`;
  }

  const reason = String(event.reason || '?');
  const exitCode = event.exitCode === undefined ? '?' : String(event.exitCode);
  const teardown = event.isDestroyed && reason === 'killed' ? ' (expected teardown)' : '';

  return `[renderer:${kind}] render-process-gone reason=${reason} exitCode=${exitCode}${teardown}`;
}

type LifecycleListener = (...args: never[]) => void;

/**
 * Attach renderer lifecycle listeners to a window. Returns a dispose()
 * that removes every listener (window recreation must not stack handlers).
 */
export function installWindowRendererLifecycle(
  win: LifecycleWindowLike,
  options: WindowRendererLifecycleOptions,
): () => void {
  const kind = options.kind;
  const { log, reload, onCrashLoopSuppressed } = options.callbacks;
  const reloadWindowMs = options.reloadWindowMs ?? DEFAULT_RELOAD_WINDOW_MS;
  const reloadMax = options.reloadMax ?? DEFAULT_RELOAD_MAX;
  const now = options.now;
  const budgetRef = options.recentReloadTimesRef ?? { current: [] as number[] };
  const contents = win.webContents;

  const pruneBudget = (nowMs: number): void => {
    budgetRef.current = pruneReloadTimes(budgetRef.current, nowMs, reloadWindowMs);
  };

  const deferredReload = (nowMs: number, context: string): void => {
    pushReloadTime(budgetRef.current, nowMs);
    setImmediate(() => {
      if (win.isDestroyed()) {
        return;
      }
      try {
        reload?.();
      } catch (error) {
        log(`[renderer:${kind}] reload after ${context} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
  };

  const onRendererGone: LifecycleListener = ((_event: unknown, details?: RendererLifecycleDetails) => {
    const destroyed = win.isDestroyed();
    log(describeRendererLifecycleEvent({ kind, event: 'render-process-gone', ...details, isDestroyed: destroyed }));

    const nowMs = safeNow(now);
    pruneBudget(nowMs);

    const decision = shouldReloadAfterRendererGone({
      reason: details?.reason,
      isDestroyed: destroyed,
      recentReloadTimes: budgetRef.current,
      reloadWindowMs,
      reloadMax,
      now: () => nowMs,
    });

    if (!decision.reload) {
      if (decision.suppressedReason === 'crash-loop') {
        log(
          `[renderer:${kind}] suppressing reload: ${budgetRef.current.length} crashes within ${reloadWindowMs}ms (likely a crash loop)`,
        );
        onCrashLoopSuppressed?.(details);
      }
      return;
    }

    if (typeof reload !== 'function') {
      return;
    }

    deferredReload(nowMs, 'crash');
  }) as LifecycleListener;

  const onUnresponsive: LifecycleListener = (() => {
    log(describeRendererLifecycleEvent({ kind, event: 'unresponsive' }));
  }) as LifecycleListener;

  const onDidFailLoad: LifecycleListener = ((
    _event: unknown,
    errorCode: unknown,
    _errorDescription: unknown,
    validatedURL: unknown,
    isMainFrame?: unknown,
  ) => {
    if (isMainFrame !== true) {
      return;
    }

    const code = typeof errorCode === 'number' ? errorCode : String(errorCode ?? '');
    log(describeRendererLifecycleEvent({ kind, event: 'did-fail-load', errorCode: code, url: String(validatedURL ?? '') }));

    if (!options.reloadOnFailedLoad) {
      return;
    }

    const nowMs = safeNow(now);
    pruneBudget(nowMs);

    const decision = shouldReloadAfterFailedLoad({
      errorCode: code,
      isMainFrame: true,
      recentReloadTimes: budgetRef.current,
      reloadWindowMs,
      reloadMax,
      now: () => nowMs,
    });

    if (!decision.reload) {
      if (decision.surfaceError) {
        log(
          `[renderer:${kind}] suppressing reload: ${budgetRef.current.length} failed loads within ${reloadWindowMs}ms; surfacing visible error instead of a blank window`,
        );
        options.callbacks.onFailedLoadBudgetExhausted?.({
          errorCode: code,
          isMainFrame: true,
          url: String(validatedURL ?? ''),
        });
      }
      return;
    }

    if (typeof reload !== 'function') {
      return;
    }

    deferredReload(nowMs, 'failed load');
  }) as LifecycleListener;

  contents.on('render-process-gone', onRendererGone);
  contents.on('unresponsive', onUnresponsive);
  contents.on('did-fail-load', onDidFailLoad);

  let disposed = false;

  return () => {
    if (disposed) {
      return;
    }
    disposed = true;

    if (typeof contents.removeListener === 'function') {
      contents.removeListener('render-process-gone', onRendererGone);
      contents.removeListener('unresponsive', onUnresponsive);
      contents.removeListener('did-fail-load', onDidFailLoad);
    }
  };
}

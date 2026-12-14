/**
 * First-run setup gate.
 *
 * Blocks only while the backend reports `bootstrap-needed` and the local
 * bootstrap has not been confirmed: one shared waiter promise, settle via
 * continue-local / remote-applied / reset, and a stuck timer so a choice
 * nobody answers is logged instead of hanging silently forever.
 *
 * The gate is Electron-free; the caller supplies the backend-kind source,
 * the prompt surface and the decision actions.
 */

export interface FirstRunSetupBackend {
  readonly activeRoot?: string;
  readonly kind?: string;
  readonly platform?: string;
}

export interface FirstRunSetupGateOptions {
  readonly hideChoice?: () => void;
  readonly log?: (message: string) => void;
  readonly onStuck?: (backend: FirstRunSetupBackend, stuckAfterMs: number) => void;
  readonly promptChoice?: (backend: FirstRunSetupBackend) => void;
  readonly stuckAfterMs?: number;
}

export type FirstRunSetupDecision = 'continue-local' | 'remote-applied' | 'reset';

export interface FirstRunSetupGate {
  readonly wait: (backend?: FirstRunSetupBackend | null) => Promise<FirstRunSetupDecision>;
  readonly shouldGate: (backend?: FirstRunSetupBackend | null) => boolean;
  readonly continueLocal: () => void;
  readonly resetForRetry: () => void;
  readonly resetForRepair: () => void;
  readonly abandonForRemoteApply: () => boolean;
  readonly isLocalBootstrapConfirmed: () => boolean;
  readonly hasWaiter: () => boolean;
}

export function createFirstRunSetupGate(options: FirstRunSetupGateOptions = {}): FirstRunSetupGate {
  const { hideChoice, log, onStuck, promptChoice, stuckAfterMs = 120_000 } = options;
  let localBootstrapConfirmed = false;
  let waiter: {
    readonly promise: Promise<FirstRunSetupDecision>;
    readonly resolve: (decision: FirstRunSetupDecision) => void;
  } | null = null;
  let stuckTimer: ReturnType<typeof setTimeout> | null = null;

  const clearStuckTimer = (): void => {
    if (stuckTimer) {
      clearTimeout(stuckTimer);
      stuckTimer = null;
    }
  };

  const armStuckTimer = (backend: FirstRunSetupBackend): void => {
    clearStuckTimer();

    if (!Number.isFinite(stuckAfterMs) || stuckAfterMs <= 0 || typeof log !== 'function') {
      return;
    }

    stuckTimer = setTimeout(() => {
      onStuck?.(backend, stuckAfterMs);
      log(
        `[bootstrap] still waiting for first-run setup choice after ${Math.round(stuckAfterMs / 1000)}s ` +
          `(platform=${backend.platform || 'unknown'})`,
      );
    }, stuckAfterMs);

    if (typeof stuckTimer.unref === 'function') {
      stuckTimer.unref();
    }
  };

  const shouldGate = (backend?: FirstRunSetupBackend | null): boolean =>
    Boolean(backend && backend.kind === 'bootstrap-needed' && !localBootstrapConfirmed);

  const wait = async (backend?: FirstRunSetupBackend | null): Promise<FirstRunSetupDecision> => {
    if (!shouldGate(backend)) {
      return 'continue-local';
    }

    if (waiter) {
      return waiter.promise;
    }

    promptChoice?.(backend as FirstRunSetupBackend);
    armStuckTimer(backend as FirstRunSetupBackend);

    let resolveWaiter: (decision: FirstRunSetupDecision) => void = () => undefined;
    const promise = new Promise<FirstRunSetupDecision>((resolve) => {
      resolveWaiter = resolve;
    });

    waiter = { promise, resolve: resolveWaiter };
    return promise;
  };

  const settleWaiter = (decision: FirstRunSetupDecision): boolean => {
    clearStuckTimer();

    if (!waiter) {
      return false;
    }

    const activeWaiter = waiter;
    waiter = null;
    activeWaiter.resolve(decision);
    return true;
  };

  const continueLocal = (): void => {
    localBootstrapConfirmed = true;
    settleWaiter('continue-local');
  };

  const resetForRetry = (): void => {
    settleWaiter('reset');
  };

  const resetForRepair = (): void => {
    resetForRetry();
    localBootstrapConfirmed = false;
  };

  const abandonForRemoteApply = (): boolean => {
    const resumedWaiter = settleWaiter('remote-applied');

    if (!resumedWaiter) {
      return false;
    }

    localBootstrapConfirmed = false;
    hideChoice?.();
    return true;
  };

  return {
    abandonForRemoteApply,
    continueLocal,
    hasWaiter: () => Boolean(waiter),
    isLocalBootstrapConfirmed: () => localBootstrapConfirmed,
    resetForRepair,
    resetForRetry,
    shouldGate,
    wait,
  };
}

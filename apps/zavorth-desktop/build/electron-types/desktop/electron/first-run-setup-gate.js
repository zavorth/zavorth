export function createFirstRunSetupGate({ hideChoice, log, onStuck, promptChoice, stuckAfterMs = 120000 } = {}) {
    let localBootstrapConfirmed = false;
    let waiter = null;
    let stuckTimer = null;
    const clearStuckTimer = () => {
        if (stuckTimer) {
            clearTimeout(stuckTimer);
            stuckTimer = null;
        }
    };
    const armStuckTimer = (backend) => {
        clearStuckTimer();
        if (!Number.isFinite(stuckAfterMs) || stuckAfterMs <= 0 || typeof log !== 'function') {
            return;
        }
        stuckTimer = setTimeout(() => {
            onStuck?.(backend, stuckAfterMs);
            log(`[bootstrap] still waiting for first-run setup choice after ${Math.round(stuckAfterMs / 1000)}s ` +
                `(platform=${backend?.platform || 'unknown'})`);
        }, stuckAfterMs);
        if (typeof stuckTimer.unref === 'function') {
            stuckTimer.unref();
        }
    };
    const shouldGate = (backend) => Boolean(backend && backend.kind === 'bootstrap-needed' && !localBootstrapConfirmed);
    const wait = async (backend) => {
        if (!shouldGate(backend)) {
            return 'continue-local';
        }
        if (waiter) {
            return waiter.promise;
        }
        promptChoice?.(backend);
        armStuckTimer(backend);
        let resolveWaiter = () => { };
        const promise = new Promise(resolve => {
            resolveWaiter = resolve;
        });
        waiter = { promise, resolve: resolveWaiter };
        return promise;
    };
    const settleWaiter = (decision) => {
        clearStuckTimer();
        if (!waiter) {
            return false;
        }
        const activeWaiter = waiter;
        waiter = null;
        activeWaiter.resolve(decision);
        return true;
    };
    const continueLocal = () => {
        localBootstrapConfirmed = true;
        settleWaiter('continue-local');
    };
    const resetForRetry = () => {
        // Reset paths are followed by a renderer reload / fresh startHermes() call.
        // Settle the old boot explicitly so it cannot fall through into local
        // bootstrap and cannot leak a forever-pending connection promise.
        settleWaiter('reset');
    };
    const resetForRepair = () => {
        resetForRetry();
        localBootstrapConfirmed = false;
    };
    const abandonForRemoteApply = () => {
        // Resume the gated startHermes() with an explicit remote decision. The
        // caller re-resolves the newly-persisted remote config instead of falling
        // through into local bootstrap or leaking the original connection promise.
        const resumedWaiter = settleWaiter('remote-applied');
        if (!resumedWaiter) {
            return false;
        }
        localBootstrapConfirmed = false;
        hideChoice?.();
        return true;
    };
    const isLocalBootstrapConfirmed = () => localBootstrapConfirmed;
    const hasWaiter = () => Boolean(waiter);
    return {
        abandonForRemoteApply,
        continueLocal,
        hasWaiter,
        isLocalBootstrapConfirmed,
        resetForRepair,
        resetForRetry,
        shouldGate,
        wait
    };
}

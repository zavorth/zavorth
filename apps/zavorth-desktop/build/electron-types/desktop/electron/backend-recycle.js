/**
 * Recycle a Desktop-owned backend after a code-skew 503.
 *
 * Closing the local tunnel/child is not enough for SSH: `serve --isolated`
 * detaches with setsid/nohup, so a reconnect would reuse the still-alive
 * stale process via the lockfile. Kill the owned remote serve first (while
 * the SSH channel can still exec), then tear down the local child — the
 * same order as connection apply (#97046, #91668).
 */
export function recycleOwnedBackendTarget(profile, primaryProfile) {
    const key = String(profile ?? '').trim();
    return !key || key === primaryProfile ? 'primary' : 'pool';
}
export async function recycleOwnedBackend(deps) {
    const target = recycleOwnedBackendTarget(deps.profile, deps.primaryProfile);
    const profile = String(deps.profile ?? '').trim();
    if (target === 'primary') {
        await deps.teardownSsh('');
        await deps.teardownPrimary();
        deps.notifyApplied();
        return target;
    }
    await deps.teardownSsh(profile);
    await deps.teardownPool(profile);
    return target;
}

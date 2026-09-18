/**
 * Helpers for local dashboard session-token discovery.
 *
 * The desktop main process can pass HERMES_DASHBOARD_SESSION_TOKEN when it
 * spawns the local dashboard, but the dashboard is the source of truth for the
 * token it actually serves to the renderer. If those drift, HTTP readiness
 * probes still pass while /api/ws rejects the renderer's token.
 */
declare const DEFAULT_TOKEN_FETCH_TIMEOUT_MS = 3000;
declare function fetchPublicText(url: any, options?: any): Promise<string>;
declare function extractInjectedDashboardToken(html: any): any;
declare function dashboardIndexUrl(baseUrl: any): string;
declare function resolveServedDashboardToken(baseUrl: any, fallbackToken: any, options?: any): Promise<any>;
/**
 * A served token that differs from our spawn token while our child is DEAD
 * came from a process we did not spawn (orphan/port squatter that satisfied
 * the public /api/status readiness probe). With a live child the mismatch is
 * benign: our own backend regenerated the token because the env pin did not
 * survive the spawn.
 */
declare function isForeignBackendToken({ servedToken, spawnToken, childAlive }: {
    servedToken: any;
    spawnToken: any;
    childAlive: any;
}): boolean;
/**
 * Resolve the token the backend actually serves, adopting benign drift and
 * failing loudly on a foreign backend. `childAlive` is a thunk so liveness is
 * sampled after the fetch, not before.
 */
declare function adoptServedDashboardToken(baseUrl: any, spawnToken: any, { childAlive, label, ...options }: {
    [x: string]: any;
    childAlive: any;
    label?: string;
}): Promise<any>;
export { adoptServedDashboardToken, dashboardIndexUrl, DEFAULT_TOKEN_FETCH_TIMEOUT_MS, extractInjectedDashboardToken, fetchPublicText, isForeignBackendToken, resolveServedDashboardToken };

/**
 * Shared admission classifier for the authenticated web app HTTP path.
 *
 * The web app host (WebAppService) and the control-surface dispatcher
 * (ZavorthControlServiceHelpers) must agree on exactly which request paths
 * the web app runtime routes own. Both call this classifier so a namespace
 * can never be reachable through one entry point and invisible through the
 * other, while the authorization performed by the web app host stays the
 * only gate in front of every admitted route.
 *
 * Admission is prefix based for the owned namespaces. The retired route
 * candidates are denied by exact method + path, so the surviving sibling
 * verb stays reachable while the retired route does not.
 */

// Namespaces already served by the web app runtime routes.
const ADMITTED_PREFIXES = [
  '/api/web',
  '/api/templates',
  '/api/surface',
  '/api/sessions',
  '/api/memory',
  '/api/identity',
  '/api/runtimes',
  '/api/approvals',
  '/api/prism',
  '/api/value-hub',
  '/api/chat',
] as const;

// MIGRATE namespaces promoted into the authenticated web app path.
const ADMITTED_MIGRATE_PREFIXES = [
  '/api/marketplace/',
  '/api/external-agents/',
  '/api/channels/',
  '/api/studio/media/',
  '/api/retrieval/',
  '/api/transcription/',
] as const;

// Namespaces owned by another host. Admitting them here would create a
// weaker-auth duplicate of a route that already has its own gate: webhook
// ingress stays with the control core routes, and the plugin kernel stays
// with the management-auth-gated gateway routes.
const EXCLUDED_PREFIXES = [
  '/api/webhooks',
  '/api/plugins/kernel',
] as const;

// Retired route candidates: denied by exact method + path.
const DENIED_ROUTES: ReadonlyArray<{ method: string; pathname: string }> = [
  { method: 'GET', pathname: '/api/runtime/bot-screen' },
  { method: 'POST', pathname: '/api/runtime/bot-screen' },
  { method: 'POST', pathname: '/api/observability/trajectory' },
  { method: 'GET', pathname: '/api/retrieval/captures' },
  { method: 'GET', pathname: '/api/channels/whatsapp/status' },
];

// Trajectory is read-only through the web app path; the write verb is retired.
const TRAJECTORY_PATH = '/api/observability/trajectory';

/**
 * Reports whether a request belongs to a namespace owned by the authenticated
 * web app runtime routes.
 *
 * @param method HTTP method of the request (case insensitive).
 * @param pathname Request path, already normalized by the caller.
 */
export function isWebAppRuntimeRouteAdmitted(method: string | undefined, pathname: string): boolean {
  const normalizedMethod = String(method || '').trim().toUpperCase();
  const normalizedPath = String(pathname || '').trim();
  if (!normalizedPath) {
    return false;
  }

  for (const denied of DENIED_ROUTES) {
    if (normalizedMethod === denied.method && normalizedPath === denied.pathname) {
      return false;
    }
  }

  if (EXCLUDED_PREFIXES.some((prefix) => normalizedPath.startsWith(prefix))) {
    return false;
  }

  if (normalizedPath === TRAJECTORY_PATH) {
    return normalizedMethod === 'GET';
  }

  if (ADMITTED_MIGRATE_PREFIXES.some((prefix) => normalizedPath.startsWith(prefix))) {
    return true;
  }

  return ADMITTED_PREFIXES.some((prefix) => normalizedPath.startsWith(prefix));
}

/**
 * Route contract for the transparent local control session.
 *
 * The operator surface opens, renews, and closes a renewable server session
 * through these paths. The browser reaches them on its own origin so the
 * HttpOnly cookie is set and cleared by the same server that owns the session
 * authority. The predicate lives in the contracts layer because the native
 * host, the web app, and the presentation dispatcher must agree on exactly
 * these paths.
 */

export const CONTROL_SESSION_OPEN_PATH = '/api/session';
export const CONTROL_SESSION_RENEW_PATH = '/api/session/renew';

/**
 * Reports whether a request path addresses the control-session lifecycle.
 *
 * The match is exact on purpose: a longer path such as `/api/session/other`
 * is not a session route and must not be served by the session handlers.
 */
export function isControlSessionRoutePath(pathname: string): boolean {
  const normalized = String(pathname || '').trim();
  return normalized === CONTROL_SESSION_OPEN_PATH || normalized === CONTROL_SESSION_RENEW_PATH;
}

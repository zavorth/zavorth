/**
 * Shared reader for the presented local control-session credential.
 *
 * A control session is presented as an HttpOnly cookie so the operator surface
 * never holds a reusable secret in renderer-accessible storage, and as a header
 * so non-browser local clients can present the same credential. Both names live
 * here so the authentication boundary, the context provider, and the session
 * routes agree on one credential and never read identity from a body or URL.
 */

export const CONTROL_SESSION_COOKIE_NAME = 'zavorth_control_session';
export const CONTROL_SESSION_HEADER_NAME = 'x-zavorth-session';

/**
 * Attributes of the control-session cookie.
 *
 * `HttpOnly` keeps the credential out of renderer-accessible storage, which is
 * what makes the operator surface free of reusable tokens; `SameSite=Strict`
 * refuses to send it on a cross-site navigation; `Path=/` covers every route of
 * the surface that issued it. The close route reuses these attributes with an
 * immediate `Max-Age=0` so the same spelling appears in one place only.
 */
export const CONTROL_SESSION_COOKIE_ATTRIBUTES = 'Path=/; HttpOnly; SameSite=Strict';

/**
 * Reads the control-session credential a request presents, or an empty string
 * when none is presented. An empty result is a normal, unauthenticated state:
 * the caller decides how to deny it.
 */
export function readPresentedControlSessionSecret(req: {
  headers: Record<string, string | string[] | undefined>;
}): string {
  const header = String(req.headers[CONTROL_SESSION_HEADER_NAME] || '').trim();
  if (header) {
    return header;
  }

  for (const entry of String(req.headers.cookie || '').split(';')) {
    const [name, ...value] = entry.trim().split('=');
    if (name === CONTROL_SESSION_COOKIE_NAME) {
      return decodeURIComponent(value.join('=').trim());
    }
  }

  return '';
}
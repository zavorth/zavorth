/**
 * Runtime Authentication Session Management
 *
 * The operator surface authenticates with a renewable session that the server
 * owns. The browser receives an HttpOnly cookie and never holds a reusable
 * token: there is no URL extraction, no renderer storage, and no custom
 * credential header. Because the cookie is unreadable by design, the renderer
 * discovers whether it is authenticated by asking the server.
 *
 * The flow is transparent. A renewal is attempted first because it both
 * verifies the live session and extends it; only when no usable session
 * exists does the renderer ask for a new one. Logging out closes the session
 * server-side, so the credential stops working immediately.
 */

export const CONTROL_SESSION_OPEN_PATH = '/api/session';
export const CONTROL_SESSION_RENEW_PATH = '/api/session/renew';

export type ControlSessionAction = 'renewed' | 'opened' | 'closed' | 'unavailable';

export type ControlSessionOutcome = {
  ok: boolean;
  action: ControlSessionAction;
  status: number;
};

function unavailableOutcome(status: number): ControlSessionOutcome {
  return { ok: false, action: 'unavailable', status };
}

/**
 * Removes a legacy token parameter from the address bar without ever reading
 * its value into the renderer. A URL that still carries one must not keep it in
 * the history entry, the address bar, or a copied link.
 */
export function scrubLegacyTokenFromLocation(): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const url = new URL(window.location.href);
    let changed = false;

    if (url.searchParams.has('token')) {
      url.searchParams.delete('token');
      changed = true;
    }

    const rawHash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(rawHash);
    if (hashParams.has('token')) {
      hashParams.delete('token');
      const nextHash = hashParams.toString();
      url.hash = nextHash ? `#${nextHash}` : '';
      changed = true;
    }

    if (changed) {
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // A malformed location cannot be scrubbed; the session flow still runs.
  }
}

async function requestControlSession(
  path: string,
  method: 'POST' | 'DELETE',
): Promise<Response | null> {
  if (typeof fetch !== 'function') {
    return null;
  }

  try {
    return await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  } catch {
    return null;
  }
}

/** Asks the server for a new session and receives it as an HttpOnly cookie. */
export async function openControlSession(): Promise<ControlSessionOutcome> {
  const response = await requestControlSession(CONTROL_SESSION_OPEN_PATH, 'POST');
  if (!response) {
    return unavailableOutcome(0);
  }
  if (!response.ok) {
    return unavailableOutcome(response.status);
  }
  return { ok: true, action: 'opened', status: response.status };
}

/**
 * Renews the live session. The server answers only while the presented
 * session is still valid, so a renewal also reports whether the renderer is
 * authenticated at all.
 */
export async function renewControlSession(): Promise<ControlSessionOutcome> {
  const response = await requestControlSession(CONTROL_SESSION_RENEW_PATH, 'POST');
  if (!response) {
    return unavailableOutcome(0);
  }
  if (!response.ok) {
    return unavailableOutcome(response.status);
  }
  return { ok: true, action: 'renewed', status: response.status };
}

/** Closes the session server-side and clears the cookie. */
export async function closeControlSession(): Promise<ControlSessionOutcome> {
  const response = await requestControlSession(CONTROL_SESSION_OPEN_PATH, 'DELETE');
  if (!response) {
    return unavailableOutcome(0);
  }
  if (!response.ok) {
    return unavailableOutcome(response.status);
  }
  return { ok: true, action: 'closed', status: response.status };
}

/**
 * Establishes an authenticated session when the renderer has none.
 *
 * The renewal is attempted first so a live session is extended instead of
 * replaced, and so a revoked or expired session is detected before a new one
 * is minted.
 */
export async function ensureControlSession(): Promise<ControlSessionOutcome> {
  const renewed = await renewControlSession();
  if (renewed.ok) {
    return renewed;
  }
  return openControlSession();
}

/**
 * Prepares the renderer for the session flow: scrubs a legacy token from the
 * address bar and establishes a session in the background.
 */
export function initializeRuntimeAuth(): void {
  if (typeof window === 'undefined') {
    return;
  }

  scrubLegacyTokenFromLocation();
  void ensureControlSession();
}

// Auto-initialize on module load
if (typeof window !== 'undefined') {
  initializeRuntimeAuth();
}

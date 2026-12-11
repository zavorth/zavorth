import { rendererLogger } from '../logging/rendererLogger.js';
/**
 * Browser-mode HttpOnly cookie session lifecycle for the unified Zavorth Desktop surface.
 * In Electron, native IPC owns gateway credentials; in browser mode, the server owns
 * the session via an HttpOnly cookie with no tokens stored in renderer storage or URLs.
 */

export const CONTROL_SESSION_OPEN_PATH = '/api/session';
export const CONTROL_SESSION_RENEW_PATH = '/api/session/renew';

export type ControlSessionAction = 'renewed' | 'opened' | 'closed' | 'unavailable';

export interface ControlSessionOutcome {
  readonly ok: boolean;
  readonly action: ControlSessionAction;
  readonly status: number;
}

function unavailableOutcome(status: number): ControlSessionOutcome {
  return { ok: false, action: 'unavailable', status };
}

/** Removes any legacy `token` query/hash parameter from the browser address bar. */
export function scrubLegacyTokenFromLocation(): void {
  if (typeof window === 'undefined') return;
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
  } catch (error) { rendererLogger.debug('Ignore malformed location URLs', error); }
}

async function requestControlSession(
  requestPath: string,
  method: 'POST' | 'DELETE',
): Promise<Response | null> {
  if (typeof fetch !== 'function') return null;
  try {
    return await fetch(requestPath, {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  } catch {
    return null;
  }
}

export async function openControlSession(): Promise<ControlSessionOutcome> {
  const response = await requestControlSession(CONTROL_SESSION_OPEN_PATH, 'POST');
  if (!response) return unavailableOutcome(0);
  if (!response.ok) return unavailableOutcome(response.status);
  return { ok: true, action: 'opened', status: response.status };
}

export async function renewControlSession(): Promise<ControlSessionOutcome> {
  const response = await requestControlSession(CONTROL_SESSION_RENEW_PATH, 'POST');
  if (!response) return unavailableOutcome(0);
  if (!response.ok) return unavailableOutcome(response.status);
  return { ok: true, action: 'renewed', status: response.status };
}

export async function closeControlSession(): Promise<ControlSessionOutcome> {
  const response = await requestControlSession(CONTROL_SESSION_OPEN_PATH, 'DELETE');
  if (!response) return unavailableOutcome(0);
  if (!response.ok) return unavailableOutcome(response.status);
  return { ok: true, action: 'closed', status: response.status };
}

export async function ensureControlSession(): Promise<ControlSessionOutcome> {
  const renewed = await renewControlSession();
  if (renewed.ok) return renewed;
  return openControlSession();
}

export function initializeRuntimeBrowserAuth(): void {
  if (typeof window === 'undefined') return;
  scrubLegacyTokenFromLocation();
  if (window.zavorthDesktop) return;
  void ensureControlSession();
}

/**
 * Zavorth Control Vite Shell Application
 *
 * Provides browser authentication token storage reading from
 * tab-scoped sessionStorage first with localStorage fallback.
 */

export function resolveControlBearerToken(): string | null {
  const sessionToken = sessionStorage.getItem('zavorth.zavorthControl.webToken');
  if (sessionToken) return sessionToken;
  return localStorage.getItem('zavorth.zavorthControl.webToken');
}

export function resolveControlSessionId(): string | null {
  return sessionStorage.getItem('zavorth.zavorthControl.sessionId');
}

/**
 * Runtime Authentication Session Management
 *
 * Handles extraction of authentication tokens from URL hash/query parameters
 * and persists them to sessionStorage for the Zavorth Control session.
 */

function resolveAuthStorageKey(): string {
  return 'zavorth.zavorthControl.webToken';
}

function extractTokenFromUrl(url: URL): string | null {
  const hashParams = new URLSearchParams(url.hash.slice(1));
  const tokenFromHash = String(hashParams.get('token') || '').trim();
  const tokenFromQuery = String(url.searchParams.get('token') || '').trim();
  const tokenFromUrl = tokenFromHash || tokenFromQuery;

  if (tokenFromUrl) {
    const authStorageKey = resolveAuthStorageKey();
    sessionStorage.setItem(authStorageKey, tokenFromUrl);
    url.searchParams.delete('token');
    hashParams.delete('token');
    return tokenFromUrl;
  }

  return null;
}

export function initializeRuntimeAuth(): void {
  if (typeof window !== 'undefined') {
    try {
      const url = new URL(window.location.href);
      extractTokenFromUrl(url);
      // Clean the URL without the token
      window.history.replaceState({}, document.title, url.toString());
    } catch {
      // Ignore errors during auth initialization
    }
  }
}

// Auto-initialize on module load
if (typeof window !== 'undefined') {
  initializeRuntimeAuth();
}
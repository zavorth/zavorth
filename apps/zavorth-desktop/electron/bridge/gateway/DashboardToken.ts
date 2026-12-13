/**
 * Served dashboard session-token discovery.
 *
 * The dashboard is the source of truth for the token it actually serves to
 * the renderer. If the spawn-time token and the served token drift, HTTP
 * readiness probes still pass while /api/ws rejects the renderer's token.
 */

export const DEFAULT_TOKEN_FETCH_TIMEOUT_MS = 3_000;

export interface ServedTokenOptions {
  timeoutMs?: number;
  rememberLog?: (message: string) => void;
  fetchText?: (url: string, options?: { timeoutMs?: number }) => Promise<string>;
}

async function fetchPublicText(url: string, options: { timeoutMs?: number } = {}): Promise<string> {
  const { protocol } = new URL(url);

  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error(`Unsupported Zavorth backend URL protocol: ${protocol}`);
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TOKEN_FETCH_TIMEOUT_MS;

  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) }).catch((error: unknown) => {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error(`Timed out connecting to Zavorth backend after ${timeoutMs}ms`);
    }
    throw error;
  });

  const text = await res.text();

  if (!res.ok) {
    throw new Error(`${res.status}: ${text || res.statusText}`);
  }

  return text;
}

export function extractInjectedDashboardToken(html: unknown): string | null {
  const match = /window\.__ZAVORTH_SESSION_TOKEN__\s*=\s*("(?:\\.|[^"\\])*")/.exec(String(html ?? ''));

  if (!match) {
    return null;
  }

  try {
    return JSON.parse(match[1] ?? 'null') as string;
  } catch {
    return null;
  }
}

export function dashboardIndexUrl(baseUrl: string): string {
  return `${String(baseUrl || '').replace(/\/+$/, '')}/`;
}

export async function resolveServedDashboardToken(
  baseUrl: string,
  fallbackToken: string,
  options: ServedTokenOptions = {},
): Promise<string> {
  const fetchText = options.fetchText ?? fetchPublicText;

  const html = await fetchText(dashboardIndexUrl(baseUrl), {
    timeoutMs: options.timeoutMs ?? DEFAULT_TOKEN_FETCH_TIMEOUT_MS,
  });

  const servedToken = extractInjectedDashboardToken(html);

  if (servedToken && servedToken !== fallbackToken && typeof options.rememberLog === 'function') {
    options.rememberLog('[boot] dashboard served a different session token; using served token for WebSocket auth');
  }

  return servedToken || fallbackToken;
}

/**
 * A served token that differs from our spawn token while our child is DEAD
 * came from a process we did not spawn (orphan/port squatter that satisfied
 * the public readiness probe). With a live child the mismatch is benign:
 * our own backend regenerated the token because the env pin did not
 * survive the spawn.
 */
export function isForeignBackendToken(input: {
  servedToken: string | null;
  spawnToken: string;
  childAlive: boolean;
}): boolean {
  return Boolean(input.servedToken) && input.servedToken !== input.spawnToken && !input.childAlive;
}

/**
 * Resolve the token the backend actually serves, adopting benign drift and
 * failing loudly on a foreign backend. `childAlive` is a thunk so liveness
 * is sampled after the fetch, not before.
 */
export async function adoptServedDashboardToken(
  baseUrl: string,
  spawnToken: string,
  options: ServedTokenOptions & { childAlive: () => boolean; label?: string },
): Promise<string> {
  const label = options.label ?? 'Zavorth backend';
  const servedToken = await resolveServedDashboardToken(baseUrl, spawnToken, options).catch((error: unknown) => {
    options.rememberLog?.(
      `[boot] could not read served dashboard token (${label}): ${error instanceof Error ? error.message : String(error)}`,
    );
    return spawnToken;
  });

  if (isForeignBackendToken({ servedToken, spawnToken, childAlive: options.childAlive() })) {
    throw new Error(
      `${label} exited and ${dashboardIndexUrl(baseUrl)} is served by a process we did not spawn; refusing its session token.`,
    );
  }

  return servedToken;
}

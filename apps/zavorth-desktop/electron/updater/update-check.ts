/**
 * Passive update check against the GitHub Releases API.
 *
 * The check reads one fact — the latest published tag — and compares it with
 * the running version. It never reports "up to date" without a tag, and a
 * failure is an error, not a silent success. The network call is injected so
 * the comparison and cache policy are unit-testable without Electron.
 */

export const UPDATE_CHECK_TTL_MS = 24 * 60 * 60 * 1000;
export const UPDATE_CHECK_FAILURE_TTL_MS = 60 * 60 * 1000;

export type UpdateCheckStatus = 'up-to-date' | 'available' | 'unavailable' | 'error';

export interface UpdateCheckResult {
  readonly status: UpdateCheckStatus;
  readonly version?: string;
  readonly message?: string;
  readonly url?: string;
}

export interface UpdateCheckCache {
  readonly fetchedAt: number;
  readonly currentVersion: string;
  readonly result: UpdateCheckResult;
}

export interface UpdateCheckOptions {
  readonly currentVersion: string;
  readonly fetchImpl: typeof fetch;
  readonly repo: string;
  readonly now?: number;
  readonly cached?: UpdateCheckCache | null;
}

const RELEASE_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'Zavorth-Desktop',
} as const;

/** Compares two dotted versions, ignoring a leading `v`, prerelease and build metadata. */
export function compareSemver(currentVersion: string, targetVersion: string): number {
  const parts = (value: string): number[] =>
    value
      .replace(/^v/i, '')
      .split('-')[0]
      .split('+')[0]
      .split('.')
      .map((part) => {
        const parsed = Number.parseInt(part, 10);
        return Number.isNaN(parsed) ? 0 : parsed;
      });

  const [currentMajor = 0, currentMinor = 0, currentPatch = 0] = parts(currentVersion);
  const [targetMajor = 0, targetMinor = 0, targetPatch = 0] = parts(targetVersion);

  if (currentMajor !== targetMajor) return currentMajor < targetMajor ? -1 : 1;
  if (currentMinor !== targetMinor) return currentMinor < targetMinor ? -1 : 1;
  if (currentPatch !== targetPatch) return currentPatch < targetPatch ? -1 : 1;
  return 0;
}

/**
 * Whether a cached result still answers the question.
 *
 * A different running version invalidates the cache immediately, so the app
 * never shows a stale answer after it was updated.
 */
export function cacheIsFresh(
  cache: UpdateCheckCache | null | undefined,
  options: { readonly currentVersion: string; readonly now: number },
): boolean {
  if (!cache || cache.currentVersion !== options.currentVersion) return false;
  const ttl =
    cache.result.status === 'error' || cache.result.status === 'unavailable'
      ? UPDATE_CHECK_FAILURE_TTL_MS
      : UPDATE_CHECK_TTL_MS;
  return options.now - cache.fetchedAt < ttl;
}

/**
 * Maps a GitHub release payload to the result the About panel renders.
 *
 * A payload without a usable tag is not a release; returning null keeps the
 * caller in the honest error state instead of trusting a partial answer.
 */
export function parseRelease(payload: unknown, currentVersion: string): UpdateCheckResult | null {
  if (!payload || typeof payload !== 'object') return null;

  const record = payload as Record<string, unknown>;
  const rawTag = typeof record.tag_name === 'string' ? record.tag_name : '';
  if (!rawTag) return null;

  const version = rawTag.replace(/^v/i, '');
  const htmlUrl = typeof record.html_url === 'string' ? record.html_url : undefined;
  const isNewer = compareSemver(currentVersion, version) < 0;

  return {
    status: isNewer ? 'available' : 'up-to-date',
    version,
    ...(htmlUrl ? { url: htmlUrl } : {}),
  };
}

/**
 * Runs the check, reusing a fresh cache when one exists.
 *
 * The caller owns cache storage; this function only decides whether the cache
 * answers the current version.
 */
export async function checkForUpdate(options: UpdateCheckOptions): Promise<UpdateCheckResult> {
  const now = options.now ?? Date.now();
  const cached = options.cached;

  if (cached && cacheIsFresh(cached, { currentVersion: options.currentVersion, now })) {
    return cached.result;
  }

  let response: Response;
  try {
    response = await options.fetchImpl(
      `https://api.github.com/repos/${options.repo}/releases/latest`,
      { headers: RELEASE_HEADERS },
    );
  } catch (error: unknown) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'The update service could not be reached.',
    };
  }

  if (response.status === 404) {
    return {
      status: 'unavailable',
      message: 'No published release is available yet.',
    };
  }

  if (!response.ok) {
    return {
      status: 'error',
      message: `The update service answered with ${response.status}.`,
    };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return {
      status: 'error',
      message: 'The update service returned an unreadable answer.',
    };
  }

  return (
    parseRelease(payload, options.currentVersion) ?? {
      status: 'error',
      message: 'The update service returned an unrecognized release.',
    }
  );
}

/**
 * Passive update checks against the GitHub REST API instead of git.
 *
 * Every desktop client used to run `git fetch origin <branch>` (or `ls-remote`)
 * twice every 30 minutes, plus on each window focus. Multiplied across the
 * install base that is tens of millions of pack negotiations a day against one
 * repo — GitHub flagged it. A passive check only needs two facts the API gives
 * for free: the remote tip SHA (`GET /repos/{repo}/commits/{branch}` with the
 * `application/vnd.github.sha` media type — a 40-byte body) and, when the tips
 * differ, the compare endpoint's `ahead_by` + `commits[]`. `git fetch` now
 * runs only when the user actually applies an update.
 *
 * Pure helpers here (URL builders, cache policy, payload mapping) so they are
 * unit-testable without booting Electron; the bounded network call is injected.
 */

import { canonicalGitHubRemote } from './update-remote'

export const UPDATE_CHECK_TTL_MS = 24 * 60 * 60 * 1000
// A failed check (offline, 403 rate-limit) is retried sooner than a good one,
// but never on every poller tick.
export const UPDATE_CHECK_FAILURE_TTL_MS = 60 * 60 * 1000

export interface CachedUpdateCheck {
  fetchedAt: number
  currentSha: string
  branch: string
  status: Record<string, unknown> & { error?: string }
}

/** `owner/repo` for any GitHub remote form; null for non-GitHub origins. */
export function githubRepoSlug(originUrl: string): string | null {
  const canonical = canonicalGitHubRemote(originUrl)
  const match = /^github\.com\/([^/]+\/[^/]+)$/.exec(canonical)

  return match ? match[1] : null
}

export function branchTipApiUrl(slug: string, branch: string): string {
  return `https://api.github.com/repos/${slug}/commits/${encodeURIComponent(branch)}`
}

export function latestReleaseApiUrl(slug: string): string {
  return `https://api.github.com/repos/${slug}/releases/latest`
}

export function releaseManifestApiUrl(slug: string, branch = 'main'): string {
  return `https://raw.githubusercontent.com/${slug}/${encodeURIComponent(branch)}/release-manifest.json`
}

export function compareApiUrl(slug: string, currentSha: string, targetSha: string): string {
  return `https://api.github.com/repos/${slug}/compare/${currentSha}...${targetSha}`
}

/**
 * Whether a cached result still answers a passive check. The cache is keyed on
 * the local HEAD and branch: applying an update or switching branches changes
 * HEAD and invalidates it immediately, so a 24h TTL never shows a stale
 * "update available" after the user just updated.
 */
export function cacheIsFresh(
  cached: CachedUpdateCheck | null | undefined,
  { branch, currentSha, now }: { branch: string; currentSha: string; now: number }
): boolean {
  if (!cached || cached.branch !== branch || cached.currentSha !== currentSha) {
    return false
  }

  const ttl = cached.status.error ? UPDATE_CHECK_FAILURE_TTL_MS : UPDATE_CHECK_TTL_MS

  return now - cached.fetchedAt < ttl
}

export interface CompareCommit {
  sha: string
  summary: string
  author: string
  at: number
}

/**
 * Map the compare payload to the shape the update overlay renders. `ahead_by`
 * is how far the remote tip is ahead of local HEAD, i.e. the behind count; 0
 * with differing tips means local carries commits on top of origin (not
 * behind). Any shape surprise returns null so callers keep the honest
 * "update available, count unknown" state instead of trusting a partial answer.
 */
export function parseCompare(payload: unknown): { behind: number; commits: CompareCommit[] } | null {
  if (!payload || typeof payload !== 'object') {
    return null
  }

  const ahead = (payload as { ahead_by?: unknown }).ahead_by

  if (typeof ahead !== 'number' || !Number.isInteger(ahead) || ahead < 0) {
    return null
  }

  const raw = (payload as { commits?: unknown }).commits

  const commits: CompareCommit[] = Array.isArray(raw)
    ? raw
        .map(entry => {
          const sha = typeof entry?.sha === 'string' ? entry.sha : ''
          const message = typeof entry?.commit?.message === 'string' ? entry.commit.message : ''
          const author = typeof entry?.commit?.author?.name === 'string' ? entry.commit.author.name : ''

          const date =
            typeof entry?.commit?.committer?.date === 'string' ? Date.parse(entry.commit.committer.date) : NaN

          return { sha, summary: message.split('\n')[0], author, at: Number.isFinite(date) ? date : 0 }
        })
        .filter(commit => commit.sha)
        // The overlay lists newest first; compare returns oldest first.
        .reverse()
    : []

  return { behind: ahead, commits }
}

export interface ParsedRelease {
  version: string
  name: string
  body: string
  htmlUrl: string
  publishedAt: number
  updateAvailable: boolean
  behind: number
  commits: CompareCommit[]
  assetDownloadUrl?: string
}

export function compareSemver(currentVersion: string, targetVersion: string): number {
  const parseParts = (v: string): number[] => {
    const cleaned = v.replace(/^v/i, '').split('-')[0].split('+')[0]
    return cleaned.split('.').map(part => {
      const parsed = parseInt(part, 10)
      return Number.isNaN(parsed) ? 0 : parsed
    })
  }

  const [maj1 = 0, min1 = 0, pat1 = 0] = parseParts(currentVersion)
  const [maj2 = 0, min2 = 0, pat2 = 0] = parseParts(targetVersion)

  if (maj1 !== maj2) {
    return maj1 < maj2 ? -1 : 1
  }
  if (min1 !== min2) {
    return min1 < min2 ? -1 : 1
  }
  if (pat1 !== pat2) {
    return pat1 < pat2 ? -1 : 1
  }

  return 0
}

export function parseRelease(payload: unknown, currentVersion: string): ParsedRelease | null {
  if (!payload || typeof payload !== 'object') {
    return null
  }

  const record = payload as Record<string, unknown>
  const rawTag = typeof record.tag_name === 'string' ? record.tag_name : ''

  if (!rawTag) {
    return null
  }

  const latestVersion = rawTag.replace(/^v/i, '')
  const name = typeof record.name === 'string' ? record.name : rawTag
  const body = typeof record.body === 'string' ? record.body : ''
  const htmlUrl = typeof record.html_url === 'string' ? record.html_url : ''
  const publishedAt = typeof record.published_at === 'string' ? Date.parse(record.published_at) : NaN
  const isNewer = compareSemver(currentVersion, latestVersion) < 0

  let assetDownloadUrl: string | undefined
  if (Array.isArray(record.assets)) {
    const candidate = record.assets.find(entry => {
      if (!entry || typeof entry !== 'object') {
        return false
      }
      const assetName = (entry as Record<string, unknown>).name
      return typeof assetName === 'string' && (assetName.endsWith('.exe') || assetName.endsWith('.zip') || assetName.endsWith('.dmg') || assetName.endsWith('.AppImage'))
    }) as Record<string, unknown> | undefined

    if (candidate && typeof candidate.browser_download_url === 'string') {
      assetDownloadUrl = candidate.browser_download_url
    }
  }

  const commits: CompareCommit[] = isNewer
    ? [
        {
          sha: rawTag,
          summary: name,
          author: 'Zavorth Release',
          at: Number.isFinite(publishedAt) ? publishedAt : Date.now()
        }
      ]
    : []

  return {
    version: latestVersion,
    name,
    body,
    htmlUrl,
    publishedAt: Number.isFinite(publishedAt) ? publishedAt : Date.now(),
    updateAvailable: isNewer,
    behind: isNewer ? 1 : 0,
    commits,
    assetDownloadUrl
  }
}

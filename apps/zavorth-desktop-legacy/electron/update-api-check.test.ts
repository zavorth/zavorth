/**
 * Tests for electron/update-api-check.ts — the API-first passive update check.
 *
 * Why this exists: every desktop client used to `git fetch` twice every 30
 * minutes. GitHub measured tens of millions of fetch/clone requests per day
 * from the install base and asked us to poll via the API instead. These pin
 * the two load-bearing contracts: the cache answers passive checks for a full
 * day but invalidates the moment HEAD moves, and the compare payload maps to
 * an honest behind count (never a fabricated one).
 */

import assert from 'node:assert/strict'

import { test } from 'vitest'

import {
  branchTipApiUrl,
  cacheIsFresh,
  compareSemver,
  githubRepoSlug,
  latestReleaseApiUrl,
  parseCompare,
  parseRelease,
  UPDATE_CHECK_FAILURE_TTL_MS,
  UPDATE_CHECK_TTL_MS
} from './update-api-check'

const SHA_A = 'a'.repeat(40)
const SHA_B = 'b'.repeat(40)
const HOUR = 60 * 60 * 1000

test('cache serves a passive check for 24h, but not once HEAD or the branch changes', () => {
  const cached = { fetchedAt: 0, currentSha: SHA_A, branch: 'main', status: { behind: 0 } }

  assert.equal(cacheIsFresh(cached, { branch: 'main', currentSha: SHA_A, now: UPDATE_CHECK_TTL_MS - 1 }), true)
  assert.equal(cacheIsFresh(cached, { branch: 'main', currentSha: SHA_A, now: UPDATE_CHECK_TTL_MS }), false)
  // Applying an update moves HEAD: a stale "update available" must never survive it.
  assert.equal(cacheIsFresh(cached, { branch: 'main', currentSha: SHA_B, now: 1 }), false)
  assert.equal(cacheIsFresh(cached, { branch: 'bb/gui', currentSha: SHA_A, now: 1 }), false)

  // Failures retry sooner than successes, but still not on every tick.
  const failed = { ...cached, status: { error: 'fetch-failed' } }
  assert.equal(cacheIsFresh(failed, { branch: 'main', currentSha: SHA_A, now: UPDATE_CHECK_FAILURE_TTL_MS - 1 }), true)
  assert.equal(cacheIsFresh(failed, { branch: 'main', currentSha: SHA_A, now: 2 * HOUR }), false)
})

test('compare payload maps to the behind count and a newest-first commit list; malformed = null', () => {
  const payload = {
    ahead_by: 2,
    status: 'ahead',
    commits: [
      {
        sha: SHA_A,
        commit: { message: 'fix: older\n\nbody', author: { name: 'A' }, committer: { date: '2026-09-10T00:00:00Z' } }
      },
      {
        sha: SHA_B,
        commit: { message: 'feat: newer', author: { name: 'B' }, committer: { date: '2026-09-10T01:00:00Z' } }
      }
    ]
  }

  const parsed = parseCompare(payload)
  assert.equal(parsed?.behind, 2)
  assert.deepEqual(
    parsed?.commits.map(c => [c.sha, c.summary, c.author]),
    [
      [SHA_B, 'feat: newer', 'B'],
      [SHA_A, 'fix: older', 'A']
    ]
  )

  assert.equal(parseCompare({ ahead_by: -1 }), null)
  assert.equal(parseCompare({ status: 'ahead' }), null)
  assert.equal(parseCompare('nope'), null)

  // Forks and SSH forms hit the API for their own repo; non-GitHub origins don't.
  assert.equal(githubRepoSlug('git@github.com:Someone/zavorth.git'), 'someone/zavorth')
  assert.equal(githubRepoSlug('https://gitlab.example/x/y.git'), null)
  assert.equal(
    branchTipApiUrl('zavorth/zavorth', 'bb/gui'),
    'https://api.github.com/repos/zavorth/zavorth/commits/bb%2Fgui'
  )
})

test('latestReleaseApiUrl constructs correct GitHub releases latest endpoint', () => {
  assert.equal(latestReleaseApiUrl('zavorth/zavorth'), 'https://api.github.com/repos/zavorth/zavorth/releases/latest')
})

test('compareSemver accurately compares semver strings', () => {
  assert.equal(compareSemver('2.0.0', '2.0.1'), -1)
  assert.equal(compareSemver('2.1.0', '2.0.9'), 1)
  assert.equal(compareSemver('2.0.0', '2.0.0'), 0)
  assert.equal(compareSemver('v2.0.0', '2.0.1'), -1)
  assert.equal(compareSemver('2.0.0-beta.1', '2.0.0'), 0)
})

test('parseRelease parses release payload and determines whether update is available', () => {
  const payload = {
    tag_name: 'v2.1.0',
    name: 'Zavorth 2.1.0 Release',
    body: '## Features\n- Added unified updater',
    html_url: 'https://github.com/zavorth/zavorth/releases/tag/v2.1.0',
    published_at: '2026-11-06T12:00:00Z',
    assets: [
      {
        name: 'Zavorth-Setup-2.1.0.exe',
        browser_download_url: 'https://github.com/zavorth/zavorth/releases/download/v2.1.0/Zavorth-Setup-2.1.0.exe'
      }
    ]
  }

  const parsedNewer = parseRelease(payload, '2.0.0')
  assert.ok(parsedNewer)
  assert.equal(parsedNewer.updateAvailable, true)
  assert.equal(parsedNewer.behind, 1)
  assert.equal(parsedNewer.version, '2.1.0')
  assert.equal(parsedNewer.commits.length, 1)
  assert.equal(parsedNewer.commits[0].summary, 'Zavorth 2.1.0 Release')
  assert.equal(parsedNewer.assetDownloadUrl, 'https://github.com/zavorth/zavorth/releases/download/v2.1.0/Zavorth-Setup-2.1.0.exe')

  const parsedCurrent = parseRelease(payload, '2.1.0')
  assert.ok(parsedCurrent)
  assert.equal(parsedCurrent.updateAvailable, false)
  assert.equal(parsedCurrent.behind, 0)
  assert.equal(parsedCurrent.commits.length, 0)

  assert.equal(parseRelease(null, '2.0.0'), null)
  assert.equal(parseRelease({}, '2.0.0'), null)
})

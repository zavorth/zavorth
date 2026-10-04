import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ZavorthRepoStatus } from '@/global'
import { buildAnnotateEvidence } from '@/lib/annotate-evidence'

import { _resetAnnotateGitOfferForTests, markAnnotateGitOfferPending } from './annotate-git-offer'
import { $repoStatusByCwd, _resetCodingStatusForTests } from './coding-status'
import { $notifications, clearNotifications } from './notifications'
import { $reviewOpen } from './review'
import { $busy, $currentCwd, $selectedStoredSessionId } from './session'

const dirtyStatus: ZavorthRepoStatus = {
  branch: 'feat/notes',
  defaultBranch: 'main',
  detached: false,
  ahead: 0,
  behind: 0,
  staged: 1,
  unstaged: 1,
  untracked: 0,
  conflicted: 0,
  changed: 2,
  added: 8,
  removed: 2,
  files: [
    { path: 'src/a.ts', staged: true, unstaged: false, untracked: false, conflicted: false },
    { path: 'src/b.ts', staged: false, unstaged: true, untracked: false, conflicted: false }
  ]
}

const cleanStatus: ZavorthRepoStatus = { ...dirtyStatus, staged: 0, unstaged: 0, changed: 0, added: 0, removed: 0, files: [] }

function stubProbe(impl: (cwd: string) => Promise<ZavorthRepoStatus | null>) {
  ;(window as unknown as { zavorthDesktop?: unknown }).zavorthDesktop = { git: { repoStatus: impl } }
}

function flushEvidence(sessionId: null | string, note = 'note') {
  const evidence = buildAnnotateEvidence(
    [
      {
        id: 'p1',
        number: 1,
        kind: 'area' as const,
        rect: { x: 0, y: 0, width: 5, height: 5 },
        note,
        pageTitle: 'Test Page',
        pageUrl: 'http://localhost:3000',
        imageDataUrl: 'data:image/png;base64,AAA'
      }
    ],
    sessionId,
    'http://localhost:3000'
  )!

  markAnnotateGitOfferPending(evidence)

  return evidence
}

async function settleTurn(until: () => boolean) {
  $busy.set(true)
  $busy.set(false)
  await vi.waitFor(() => expect(until()).toBe(true), { timeout: 2000 })
}

async function settleBusyOnly() {
  $busy.set(true)
  $busy.set(false)
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
}

beforeEach(() => {
  _resetAnnotateGitOfferForTests()
  _resetCodingStatusForTests()
  clearNotifications()
  localStorage.clear()
  $busy.set(false)
  $currentCwd.set('/repo')
  $selectedStoredSessionId.set('session-a')
  $reviewOpen.set(false)
})

afterEach(() => {
  _resetAnnotateGitOfferForTests()
  _resetCodingStatusForTests()
  clearNotifications()
  localStorage.clear()
  $busy.set(false)
  delete (window as unknown as { zavorthDesktop?: unknown }).zavorthDesktop
})

describe('annotate git offer', () => {
  it('offers the review pane when the settled turn left changes', async () => {
    stubProbe(async () => dirtyStatus)
    flushEvidence('session-a')

    await settleTurn(() => $notifications.get().length > 0)

    const toast = $notifications.get()[0]
    expect(toast).toBeDefined()
    expect(toast.message).toContain('2 files')
    expect(toast.action).toBeDefined()

    toast.action!.onClick()
    expect($reviewOpen.get()).toBe(true)
  })

  it('stays quiet when the tree is untouched', async () => {
    const probe = vi.fn(async () => cleanStatus)
    stubProbe(probe)
    flushEvidence('session-a')

    await settleTurn(() => probe.mock.calls.length > 0 && $repoStatusByCwd.get()['/repo'] !== undefined)

    expect($notifications.get()).toEqual([])
    expect($repoStatusByCwd.get()['/repo']).toEqual(cleanStatus)
  })

  it('degrades without a git bridge (never offers)', async () => {
    $repoStatusByCwd.set({ '/repo': dirtyStatus })
    flushEvidence('session-a')

    await settleTurn(() => $repoStatusByCwd.get()['/repo'] === undefined)

    expect($notifications.get()).toEqual([])
  })

  it('ignores a settle that belongs to another conversation', async () => {
    const probe = vi.fn(async () => dirtyStatus)
    stubProbe(probe)
    flushEvidence('session-a')
    $selectedStoredSessionId.set('session-b')

    await settleBusyOnly()

    expect(probe).not.toHaveBeenCalled()
    expect($notifications.get()).toEqual([])
  })

  it('drops an expired pending marker without probing git', async () => {
    const probe = vi.fn(async () => dirtyStatus)
    stubProbe(probe)
    vi.useFakeTimers({ toFake: ['Date'] })

    try {
      flushEvidence('session-a')
      vi.setSystemTime(Date.now() + 31 * 60 * 1000)

      $busy.set(true)
      $busy.set(false)

      expect(probe).not.toHaveBeenCalled()
      expect($notifications.get()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('settles the newest flush when several fire before one turn', async () => {
    stubProbe(async () => dirtyStatus)
    const older = flushEvidence('session-a', 'older note')
    const newer = flushEvidence('session-a', 'newer note')
    expect(older.annotationsHash).not.toBe(newer.annotationsHash)

    await settleTurn(() => $notifications.get().length > 0)

    expect($notifications.get()).toHaveLength(1)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ZavorthRepoStatus } from '@/global'
import { buildAnnotateEvidence, readAnnotateEvidenceReceipt, writeAnnotateEvidenceReceipt } from '@/lib/annotate-evidence'

import { _resetAnnotateGitOfferForTests, markAnnotateGitOfferPending } from './annotate-git-offer'
import { _resetCodingStatusForTests } from './coding-status'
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

  writeAnnotateEvidenceReceipt(evidence)
  markAnnotateGitOfferPending(evidence)

  return evidence
}

async function settleTurn() {
  $busy.set(true)
  $busy.set(false)
  await vi.waitFor(() => {
    expect(readAnnotateEvidenceReceipt()?.gitOffer).toBeDefined()
  })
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

    await settleTurn()

    const receipt = readAnnotateEvidenceReceipt()
    expect(receipt?.gitOffer).toEqual({ changedFiles: 2, state: 'offered' })

    const toast = $notifications.get()[0]
    expect(toast).toBeDefined()
    expect(toast.message).toContain('2 files')
    expect(toast.action).toBeDefined()

    toast.action!.onClick()
    expect($reviewOpen.get()).toBe(true)
  })

  it('stays quiet and records clean when the tree is untouched', async () => {
    stubProbe(async () => cleanStatus)
    flushEvidence('session-a')

    await settleTurn()

    expect($notifications.get()).toEqual([])
    expect(readAnnotateEvidenceReceipt()?.gitOffer).toEqual({ changedFiles: 0, state: 'clean' })
  })

  it('degrades to unavailable without a git bridge (never offers)', async () => {
    flushEvidence('session-a')

    await settleTurn()

    expect($notifications.get()).toEqual([])
    expect(readAnnotateEvidenceReceipt()?.gitOffer).toEqual({ changedFiles: 0, state: 'unavailable' })
  })

  it('ignores a settle that belongs to another conversation', async () => {
    stubProbe(async () => dirtyStatus)
    flushEvidence('session-a')
    $selectedStoredSessionId.set('session-b')

    $busy.set(true)
    $busy.set(false)

    expect($notifications.get()).toEqual([])
    expect(readAnnotateEvidenceReceipt()?.gitOffer).toBeUndefined()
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
      expect(readAnnotateEvidenceReceipt()?.gitOffer).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('settles the newest flush when several fire before one turn', async () => {
    stubProbe(async () => dirtyStatus)
    const older = flushEvidence('session-a', 'older note')
    const newer = flushEvidence('session-a', 'newer note')
    expect(older.annotationsHash).not.toBe(newer.annotationsHash)

    await settleTurn()

    expect($notifications.get()).toHaveLength(1)
    const receipt = readAnnotateEvidenceReceipt()
    expect(receipt?.annotationsHash).toBe(newer.annotationsHash)
    expect(receipt?.gitOffer).toEqual({ changedFiles: 2, state: 'offered' })
  })
})

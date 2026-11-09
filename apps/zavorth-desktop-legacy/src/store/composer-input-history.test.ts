import { beforeEach, describe, expect, it } from 'vitest'
import {
  $perSessionBrowse,
  browseBackward,
  browseForward,
  ComposerInputHistoryCoordinator,
  deriveUserHistory,
  isBrowsingHistory,
  resetBrowseState
} from './composer-input-history'

describe('ComposerInputHistoryCoordinator', () => {
  const SESSION_PRIMARY = 'session-workspace-alpha'
  const SESSION_SECONDARY = 'session-workspace-beta'
  const SAMPLE_HISTORY = ['newest-submission', 'intermediate-submission', 'oldest-submission']

  const createMessageMock = (role: string, text: string) => ({ id: 'msg-id', role, text })

  beforeEach(() => {
    $perSessionBrowse.set({})
  })

  describe('deriveUserHistory', () => {
    it('filters empty whitespace entries and reverses chronological order to newest-first', () => {
      const messages = [
        createMessageMock('user', '   '),
        createMessageMock('assistant', 'acknowledgement response'),
        createMessageMock('user', 'first query'),
        createMessageMock('user', 'second query')
      ]

      const extracted = deriveUserHistory(messages, msg => msg.text)
      expect(extracted).toEqual(['second query', 'first query'])
    })
  })

  describe('browseBackward', () => {
    it('returns null when history ring contains no elements', () => {
      expect(browseBackward(SESSION_PRIMARY, '', [])).toBeNull()
    })

    it('snapshots active draft text and positions cursor at the latest historical query', () => {
      const result = browseBackward(SESSION_PRIMARY, 'active in-flight draft', SAMPLE_HISTORY)

      expect(result).toBe('newest-submission')
      expect($perSessionBrowse.get()[SESSION_PRIMARY]?.draftSnapshot).toBe('active in-flight draft')
      expect($perSessionBrowse.get()[SESSION_PRIMARY]?.cursor).toBe(0)
    })

    it('navigates deeper into historical ring on subsequent invocations until exhausting history', () => {
      expect(browseBackward(SESSION_PRIMARY, '', SAMPLE_HISTORY)).toBe('newest-submission')
      expect(browseBackward(SESSION_PRIMARY, '', SAMPLE_HISTORY)).toBe('intermediate-submission')
      expect(browseBackward(SESSION_PRIMARY, '', SAMPLE_HISTORY)).toBe('oldest-submission')
      expect(browseBackward(SESSION_PRIMARY, '', SAMPLE_HISTORY)).toBeNull()
    })

    it('operates reactively on fresh caller-provided ring arrays', () => {
      expect(browseBackward(SESSION_PRIMARY, '', ['recent', 'older'])).toBe('recent')
      expect(browseBackward(SESSION_PRIMARY, '', ['latest', 'recent', 'older'])).toBe('recent')
      expect(browseBackward(SESSION_PRIMARY, '', ['latest', 'recent', 'older'])).toBe('older')
    })
  })

  describe('browseForward', () => {
    it('returns null when navigation session is not active', () => {
      expect(browseForward(SESSION_PRIMARY, SAMPLE_HISTORY)).toBeNull()
    })

    it('steps forward toward present draft', () => {
      browseBackward(SESSION_PRIMARY, 'initial-draft', SAMPLE_HISTORY)
      browseBackward(SESSION_PRIMARY, '', SAMPLE_HISTORY)

      const forwardStep = browseForward(SESSION_PRIMARY, SAMPLE_HISTORY)
      expect(forwardStep).toEqual({
        text: 'newest-submission',
        returnedToPresent: false
      })
    })

    it('restores draft snapshot upon exiting past browse state', () => {
      browseBackward(SESSION_PRIMARY, 'restorable uncommitted prompt', SAMPLE_HISTORY)

      const presentStep = browseForward(SESSION_PRIMARY, SAMPLE_HISTORY)
      expect(presentStep).toEqual({
        text: 'restorable uncommitted prompt',
        returnedToPresent: true
      })
      expect(isBrowsingHistory(SESSION_PRIMARY)).toBe(false)
    })
  })

  describe('Session Isolation', () => {
    it('maintains independent browse cursors across distinct sessions', () => {
      browseBackward(SESSION_PRIMARY, 'draft-alpha', SAMPLE_HISTORY)
      browseBackward(SESSION_PRIMARY, '', SAMPLE_HISTORY)

      browseBackward(SESSION_SECONDARY, 'draft-beta', SAMPLE_HISTORY)

      const stateAlpha = $perSessionBrowse.get()[SESSION_PRIMARY]
      const stateBeta = $perSessionBrowse.get()[SESSION_SECONDARY]

      expect(stateAlpha?.cursor).toBe(1)
      expect(stateAlpha?.draftSnapshot).toBe('draft-alpha')
      expect(stateBeta?.cursor).toBe(0)
      expect(stateBeta?.draftSnapshot).toBe('draft-beta')
    })
  })

  describe('resetBrowseState', () => {
    it('resets cursor and clears draft snapshot', () => {
      browseBackward(SESSION_PRIMARY, 'stale draft', SAMPLE_HISTORY)
      resetBrowseState(SESSION_PRIMARY)

      const state = $perSessionBrowse.get()[SESSION_PRIMARY]
      expect(state?.cursor).toBe(-1)
      expect(state?.draftSnapshot).toBe('')
      expect(isBrowsingHistory(SESSION_PRIMARY)).toBe(false)
    })
  })
})

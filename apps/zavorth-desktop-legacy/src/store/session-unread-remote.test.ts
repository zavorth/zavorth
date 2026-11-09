import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionInfo } from '@/types/zavorth'

const mockRemotePatchHandler = vi.fn<(id: string, unread: boolean, profile?: null | string) => Promise<{ ok: boolean }>>(() =>
  Promise.resolve({ ok: true })
)

vi.mock('@/zavorth', () => ({
  setApiRequestProfile: () => {},
  setSessionUnreadRemote: (id: string, unread: boolean, profile?: null | string) => mockRemotePatchHandler(id, unread, profile)
}))

import { $sessions } from '@/store/session'
import { $unreadWriteGuard, clearUnreadOnOpen, markSessionUnread, watchUnreadWriteGuard } from './session-unread-remote'

const createSessionFixture = (sessionId: string, extraAttributes: Partial<SessionInfo> = {}): SessionInfo =>
  ({ id: sessionId, message_count: 1, source: 'cli', started_at: 0, title: sessionId, ...extraAttributes }) as SessionInfo

describe('SessionUnreadRemoteSynchronizer', () => {
  beforeEach(() => {
    $sessions.set([])
    $unreadWriteGuard.set(new Map())
    mockRemotePatchHandler.mockClear()
  })

  afterEach(() => {
    $sessions.set([])
    $unreadWriteGuard.set(new Map())
  })

  describe('markSessionUnread', () => {
    it('optimistically paints unread flag in memory and issues remote PATCH with owning profile', async () => {
      $sessions.set([createSessionFixture('session-alpha', { profile: 'production', unread: false })])

      await markSessionUnread('session-alpha', true)

      expect(mockRemotePatchHandler).toHaveBeenCalledWith('session-alpha', true, 'production')
      expect($sessions.get().find(s => s.id === 'session-alpha')?.unread).toBe(true)
    })

    it('ignores non-persisted transient runtime sessions devoid of stored records', async () => {
      await markSessionUnread('phantom-session-id', true)
      expect(mockRemotePatchHandler).not.toHaveBeenCalled()
    })

    it('reverts optimistic store state and propagates error if remote synchronization fails', async () => {
      $sessions.set([createSessionFixture('session-alpha', { unread: false })])
      mockRemotePatchHandler.mockImplementationOnce(() => Promise.reject(new Error('Network connectivity failure')))

      await expect(markSessionUnread('session-alpha', true)).rejects.toThrow('Network connectivity failure')

      expect($sessions.get().find(s => s.id === 'session-alpha')?.unread).toBe(false)
      expect($unreadWriteGuard.get().has('session-alpha')).toBe(false)
    })
  })

  describe('clearUnreadOnOpen', () => {
    it('avoids network overhead when session is already acknowledged as read', async () => {
      $sessions.set([createSessionFixture('session-alpha', { unread: false })])

      await clearUnreadOnOpen('session-alpha')
      expect(mockRemotePatchHandler).not.toHaveBeenCalled()
    })

    it('dispatches remote read acknowledgement utilizing profile namespace', async () => {
      $sessions.set([createSessionFixture('session-alpha', { profile: 'profile-beta', unread: true })])

      await clearUnreadOnOpen('session-alpha')

      expect(mockRemotePatchHandler).toHaveBeenCalledWith('session-alpha', false, 'profile-beta')
      expect($sessions.get().find(s => s.id === 'session-alpha')?.unread).toBe(false)
    })

    it('gracefully tolerates network failures on session opening allowing background reconciliation', async () => {
      $sessions.set([createSessionFixture('session-alpha', { unread: true })])
      mockRemotePatchHandler.mockImplementationOnce(() => Promise.reject(new Error('Gateway timeout')))

      await expect(clearUnreadOnOpen('session-alpha')).resolves.toBeUndefined()
    })
  })

  describe('watchUnreadWriteGuard', () => {
    it('evicts guard fence once server pagination response reflects the written value', () => {
      watchUnreadWriteGuard()
      const writeProtectionMap = new Map<string, { at: number; value: boolean }>()
      writeProtectionMap.set('session-alpha', { at: Date.now(), value: true })
      $unreadWriteGuard.set(writeProtectionMap)

      $sessions.set([createSessionFixture('session-alpha', { unread: true })])
      expect($unreadWriteGuard.get().has('session-alpha')).toBe(false)
    })

    it('retains guard fence while incoming page presents contradictory stale data from prior inflight query', () => {
      watchUnreadWriteGuard()
      const writeProtectionMap = new Map<string, { at: number; value: boolean }>()
      writeProtectionMap.set('session-alpha', { at: Date.now(), value: true })
      $unreadWriteGuard.set(writeProtectionMap)

      $sessions.set([createSessionFixture('session-alpha', { unread: false })])
      expect($unreadWriteGuard.get().has('session-alpha')).toBe(true)
    })
  })
})

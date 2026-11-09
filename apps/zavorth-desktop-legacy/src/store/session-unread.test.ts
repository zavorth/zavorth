import { beforeEach, describe, expect, it } from 'vitest'
import type { SessionInfo } from '@/types/zavorth'
import { makeSessionInfo } from '../test/session-info'

import { $activeGatewayProfile } from './profile'
import {
  $cronSessions,
  $messagingSessions,
  $selectedStoredSessionId,
  $sessions,
  $unreadFinishedSessionIds,
  setSelectedStoredSessionId,
  setSessions
} from './session'
import { clearAllSessionStates } from './session-states'
import {
  $sessionSeenCounts,
  $unreadFinishedMarkers,
  forgetSessionUnread,
  markSessionUnreadFinished
} from './session-unread'

const createSessionFixture = (overrides: Partial<SessionInfo>): SessionInfo =>
  makeSessionInfo({ id: 'live-session-fixture', ...overrides })

function resetSessionStores(): void {
  clearAllSessionStates()
  $sessions.set([])
  $cronSessions.set([])
  $messagingSessions.set([])
  $selectedStoredSessionId.set(null)
  $activeGatewayProfile.set('default')
  $sessionSeenCounts.set({})
  $unreadFinishedMarkers.set({})
  $unreadFinishedSessionIds.set([])
}

describe('SessionUnreadWatermarkCoordinator', () => {
  beforeEach(resetSessionStores)

  it('restores unread state from durable watermarks upon cold start detection', () => {
    $sessionSeenCounts.set({ default: { 'session-100': 3 } })
    setSessions([createSessionFixture({ id: 'session-100', message_count: 5 })])

    expect($unreadFinishedSessionIds.get()).toEqual(['session-100'])
  })

  it('seeds watermark baseline upon initial encounter avoiding false-positive unread flags', () => {
    setSessions([createSessionFixture({ id: 'session-100', message_count: 5 })])

    expect($unreadFinishedSessionIds.get()).toEqual([])
    expect($sessionSeenCounts.get()).toEqual({ default: { 'session-100': 5 } })
  })

  it('preserves live-edge markers across transient store purges and profile switches', () => {
    setSessions([createSessionFixture({ id: 'session-100', message_count: 4 })])
    markSessionUnreadFinished('session-100')
    expect($unreadFinishedSessionIds.get()).toEqual(['session-100'])

    setSessions([])
    $unreadFinishedSessionIds.set([])

    setSessions([createSessionFixture({ id: 'session-100', message_count: 4 })])
    expect($unreadFinishedSessionIds.get()).toEqual(['session-100'])
  })

  it('acknowledges watermarks and clears markers when the session is opened', () => {
    $sessionSeenCounts.set({ default: { 'session-100': 3 } })
    setSessions([createSessionFixture({ id: 'session-100', message_count: 5 })])
    markSessionUnreadFinished('session-100')

    setSelectedStoredSessionId('session-100')

    expect($unreadFinishedSessionIds.get()).toEqual([])
    expect($unreadFinishedMarkers.get()).toEqual({})
    expect($sessionSeenCounts.get()).toEqual({ default: { 'session-100': 5 } })

    setSessions([createSessionFixture({ id: 'session-100', message_count: 5 })])
    expect($unreadFinishedSessionIds.get()).toEqual([])
  })

  it('tracks message counts for active on-screen session preventing unread marks during focus', () => {
    $selectedStoredSessionId.set('session-100')
    setSessions([createSessionFixture({ id: 'session-100', message_count: 2 })])

    setSessions([createSessionFixture({ id: 'session-100', message_count: 7 })])

    expect($unreadFinishedSessionIds.get()).toEqual([])
    expect($sessionSeenCounts.get()).toEqual({ default: { 'session-100': 7 } })

    setSelectedStoredSessionId(null)
    setSessions([createSessionFixture({ id: 'session-100', message_count: 7 })])
    expect($unreadFinishedSessionIds.get()).toEqual([])
  })

  it('tracks lineage roots across auto-compression session key rotations', () => {
    $sessionSeenCounts.set({ default: { 'lineage-root-alpha': 3 } })

    setSessions([createSessionFixture({ _lineage_root_id: 'lineage-root-alpha', id: 'rotated-tip-2', message_count: 6 })])
    expect($unreadFinishedSessionIds.get()).toEqual(['rotated-tip-2'])

    setSelectedStoredSessionId('rotated-tip-2')
    expect($sessionSeenCounts.get()).toEqual({ default: { 'lineage-root-alpha': 6 } })
  })

  it('reconstructs unread states for scheduled cron sessions', () => {
    $sessionSeenCounts.set({ default: { 'cron-task-1': 1 } })
    $cronSessions.set([createSessionFixture({ id: 'cron-task-1', message_count: 3 })])

    expect($unreadFinishedSessionIds.get()).toEqual(['cron-task-1'])
  })

  it('isolates messaging sessions from raw count growth while respecting explicit completion markers', () => {
    $messagingSessions.set([createSessionFixture({ id: 'inbound-msg-1', message_count: 10 })])
    $messagingSessions.set([createSessionFixture({ id: 'inbound-msg-1', message_count: 14 })])
    expect($unreadFinishedSessionIds.get()).toEqual([])

    markSessionUnreadFinished('inbound-msg-1')
    $unreadFinishedSessionIds.set([])
    $messagingSessions.set([createSessionFixture({ id: 'inbound-msg-1', message_count: 14 })])

    expect($unreadFinishedSessionIds.get()).toEqual(['inbound-msg-1'])
  })

  it('maintains live-edge identifiers when session is not yet loaded in list records', () => {
    markSessionUnreadFinished('unflushed-session')
    setSessions([createSessionFixture({ id: 'standard-session', message_count: 2 })])

    expect($unreadFinishedSessionIds.get()).toContain('unflushed-session')
  })

  it('isolates same-id sessions belonging to different profiles', () => {
    $sessionSeenCounts.set({ alpha: { 'shared-id': 3 }, beta: { 'shared-id': 5 } })
    $unreadFinishedMarkers.set({ alpha: ['shared-id'] })

    setSessions([
      createSessionFixture({ id: 'shared-id', message_count: 5, profile: 'beta' }),
      createSessionFixture({ id: 'shared-id', message_count: 5, profile: 'alpha' })
    ])

    expect($unreadFinishedSessionIds.get()).toEqual(['shared-id'])
    expect($sessionSeenCounts.get()).toEqual({ alpha: { 'shared-id': 3 }, beta: { 'shared-id': 5 } })

    $activeGatewayProfile.set('beta')
    setSelectedStoredSessionId('shared-id')

    expect($sessionSeenCounts.get()).toEqual({ alpha: { 'shared-id': 3 }, beta: { 'shared-id': 5 } })
    expect($unreadFinishedMarkers.get()).toEqual({ alpha: ['shared-id'] })
  })

  it('forgets unread records when session is archived or purged', () => {
    $sessionSeenCounts.set({ alpha: { 'target-root': 3, 'other-root': 1 }, beta: { 'target-root': 9 } })
    $unreadFinishedMarkers.set({ alpha: ['target-root', 'retain-entry'], beta: ['target-root'] })
    $unreadFinishedSessionIds.set(['active-tip-2'])

    forgetSessionUnread(['active-tip-2', 'target-root', null, undefined], 'alpha')

    expect($sessionSeenCounts.get()).toEqual({ alpha: { 'other-root': 1 }, beta: { 'target-root': 9 } })
    expect($unreadFinishedMarkers.get()).toEqual({ alpha: ['retain-entry'], beta: ['target-root'] })
    expect($unreadFinishedSessionIds.get()).toEqual([])
  })

  it('enforces maximum markers quota by evicting oldest entries', () => {
    for (let index = 0; index < 201; index += 1) {
      markSessionUnreadFinished(`seq-session-${index}`)
    }

    const defaultMarkers = $unreadFinishedMarkers.get().default
    expect(defaultMarkers).toHaveLength(200)
    expect(defaultMarkers[0]).toBe('seq-session-1')
    expect(defaultMarkers.at(-1)).toBe('seq-session-200')
  })
})

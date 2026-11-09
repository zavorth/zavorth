import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createClientSessionState } from '@/lib/chat-runtime'
import {
  $sessionStates,
  $sessionTiles,
  clearAllSessionStates,
  dropSessionState,
  liveSessionScopes,
  openTileGatewayScopes,
  publishSessionState,
  recordSessionEventScope
} from '@/store/session-states'

const buildStateSnapshot = (overrides: Partial<ReturnType<typeof createClientSessionState>> = {}) => ({
  ...createClientSessionState('stored-primary'),
  ...overrides
})

describe('SessionStateGatewayScopeResolver', () => {
  beforeEach(() => {
    clearAllSessionStates()
    $sessionStates.set({})
  })

  describe('liveSessionScopes', () => {
    it('correlates a registry-connected busy session to its composite connection scope', () => {
      recordSessionEventScope({ connectionId: 'workstation', profile: 'default', session_id: 'rt-101' })
      publishSessionState('rt-101', buildStateSnapshot({ busy: true }))

      expect(liveSessionScopes()).toEqual(new Set(['conn:workstation::default']))
    })

    it('preserves explicit local registry session binding under composite local scope', () => {
      recordSessionEventScope({ connectionId: 'local', profile: 'default', session_id: 'rt-local-runtime' })
      publishSessionState('rt-local-runtime', buildStateSnapshot({ busy: true }))

      expect(liveSessionScopes()).toEqual(new Set(['conn:local::default']))
    })

    it('encompasses interactive sessions needing input and purges settled runtimes', () => {
      recordSessionEventScope({ connectionId: 'workstation', profile: 'default', session_id: 'rt-101' })
      publishSessionState('rt-101', buildStateSnapshot({ busy: false, needsInput: true }))

      expect(liveSessionScopes()).toEqual(new Set(['conn:workstation::default']))

      publishSessionState('rt-101', buildStateSnapshot({ busy: false, needsInput: false }))
      expect(liveSessionScopes()).toEqual(new Set())
    })

    it('ignores untagged events lacking connection metadata', () => {
      recordSessionEventScope({ profile: 'default', session_id: 'rt-101' })
      publishSessionState('rt-101', buildStateSnapshot({ busy: true }))

      expect(liveSessionScopes()).toEqual(new Set())
    })

    it('segregates identically named profiles belonging to different registry sources', () => {
      recordSessionEventScope({ connectionId: 'workstation', profile: 'default', session_id: 'rt-alpha' })
      recordSessionEventScope({ connectionId: 'compute-node', profile: 'default', session_id: 'rt-beta' })
      publishSessionState('rt-alpha', buildStateSnapshot({ busy: true }))
      publishSessionState('rt-beta', buildStateSnapshot({ busy: true }))

      expect(liveSessionScopes()).toEqual(new Set(['conn:workstation::default', 'conn:compute-node::default']))
    })

    it('removes recorded scopes when an active session runtime is explicitly dropped', () => {
      recordSessionEventScope({ connectionId: 'workstation', profile: 'default', session_id: 'rt-101' })
      publishSessionState('rt-101', buildStateSnapshot({ busy: true }))
      dropSessionState('rt-101')
      publishSessionState('rt-101', buildStateSnapshot({ busy: true }))

      expect(liveSessionScopes()).toEqual(new Set())
    })
  })

  describe('openTileGatewayScopes', () => {
    beforeEach(() => {
      $sessionTiles.set([])
    })

    afterEach(() => {
      $sessionTiles.set([])
    })

    it('maintains a local agent tile on both bare profile and explicit composite local scope', () => {
      $sessionTiles.set([
        {
          ownerRoute: { connectionId: 'local', mode: 'local', profile: 'assistant-dev' },
          storedSessionId: 'bot-chat-dev'
        }
      ])

      expect(openTileGatewayScopes()).toEqual(new Set(['assistant-dev', 'conn:local::assistant-dev']))
    })

    it('retains remote tile connections exclusively on composite registry scopes', () => {
      $sessionTiles.set([
        {
          ownerRoute: { connectionId: 'workstation', profile: 'default' },
          storedSessionId: 'bot-chat-remote'
        }
      ])

      expect(openTileGatewayScopes()).toEqual(new Set(['conn:workstation::default']))
      expect(openTileGatewayScopes().has('default')).toBe(false)
    })

    it('keys gateway keep-alive connections on route.profile rather than targetProfile', () => {
      $sessionTiles.set([
        {
          ownerRoute: {
            connectionId: 'edge-cluster',
            profile: 'reviewer',
            targetProfile: 'backend-reviewer'
          },
          storedSessionId: 'bot-chat-edge'
        }
      ])

      expect(openTileGatewayScopes()).toEqual(new Set(['conn:edge-cluster::reviewer']))
    })

    it('discards tiles devoid of owner route metadata', () => {
      $sessionTiles.set([{ storedSessionId: 'unrouted-tile' }])
      expect(openTileGatewayScopes()).toEqual(new Set())
    })
  })
})

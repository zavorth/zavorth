import { describe, expect, it } from 'vitest'
import {
  findStoredIdForRuntimeId,
  resolveRoutingSessionId,
  resolveSessionRpcOwner
} from './wiring-routing'

describe('findStoredIdForRuntimeId resolution', () => {
  it('maps active runtime identifier back to corresponding stored session identifier', () => {
    const sessionMap = new Map([
      ['stored-a', 'runtime-a'],
      ['stored-b', 'runtime-b']
    ])

    expect(findStoredIdForRuntimeId(sessionMap, 'runtime-b')).toBe('stored-b')
  })

  it('safely yields undefined for unrecognized runtime identifiers', () => {
    expect(findStoredIdForRuntimeId(new Map([['stored-a', 'runtime-a']]), 'runtime-x')).toBeUndefined()
    expect(findStoredIdForRuntimeId(new Map(), 'anything')).toBeUndefined()
  })
})

describe('resolveRoutingSessionId routing determination', () => {
  const neverResolve = (): string | undefined => undefined

  it('routes strictly through RPC target session id over ambient focused context', () => {
    const resolved = resolveRoutingSessionId({
      focusedStoredSessionId: 'default-chat',
      paramSessionId: 'runtime-bot',
      selectedStoredSessionId: 'default-chat',
      storedIdForRuntime: runtimeId => (runtimeId === 'runtime-bot' ? 'stored-bot' : undefined)
    })

    expect(resolved).toBe('stored-bot')
  })

  it('accepts raw stored identifier when runtime translation yields no match', () => {
    const resolved = resolveRoutingSessionId({
      focusedStoredSessionId: 'default-chat',
      paramSessionId: 'stored-bot-direct',
      selectedStoredSessionId: 'default-chat',
      storedIdForRuntime: neverResolve
    })

    expect(resolved).toBe('stored-bot-direct')
  })

  it('cascades to focused then selected session when parameter is missing', () => {
    expect(
      resolveRoutingSessionId({
        focusedStoredSessionId: 'focused',
        paramSessionId: undefined,
        selectedStoredSessionId: 'selected',
        storedIdForRuntime: neverResolve
      })
    ).toBe('focused')

    expect(
      resolveRoutingSessionId({
        focusedStoredSessionId: null,
        paramSessionId: undefined,
        selectedStoredSessionId: 'selected',
        storedIdForRuntime: neverResolve
      })
    ).toBe('selected')

    expect(
      resolveRoutingSessionId({
        focusedStoredSessionId: null,
        paramSessionId: undefined,
        selectedStoredSessionId: null,
        storedIdForRuntime: neverResolve
      })
    ).toBeNull()
  })
})

describe('resolveSessionRpcOwner profile routing', () => {
  const emptyResolver = () => undefined
  const localProfileFixture = { connectionId: 'local', mode: 'local' as const, profile: 'omar' }
  const remoteGatewayFixture = {
    connectionId: 'homelab',
    mode: 'remote' as const,
    profile: 'worker',
    targetProfile: 'w'
  }

  it('returns undefined when no session context is active in current request', () => {
    expect(
      resolveSessionRpcOwner({
        routingSessionId: null,
        sessionOwnerHint: emptyResolver,
        sessionRowOwner: emptyResolver,
        tileOwnerRoute: emptyResolver
      })
    ).toBeUndefined()
  })

  it('prioritizes explicit tile owner route above transient hints and row models', () => {
    const owner = resolveSessionRpcOwner({
      routingSessionId: 'stored-bot',
      sessionOwnerHint: () => localProfileFixture,
      sessionRowOwner: () => 'default',
      tileOwnerRoute: () => remoteGatewayFixture
    })

    expect(owner).toEqual(remoteGatewayFixture)
  })

  it('prioritizes exact unique session hint over presentation row profile', () => {
    const owner = resolveSessionRpcOwner({
      routingSessionId: 'stored-omar',
      sessionOwnerHint: id => (id === 'stored-omar' ? localProfileFixture : undefined),
      sessionRowOwner: () => 'default',
      tileOwnerRoute: emptyResolver
    })

    expect(owner).toEqual(localProfileFixture)
  })

  it('reconstructs connection-tagged owner from row when hint map entry is evicted', () => {
    expect(
      resolveSessionRpcOwner({
        routingSessionId: 'stored-omar',
        sessionOwnerHint: emptyResolver,
        sessionRowOwner: () => ({ connectionId: 'local', profile: 'omar' }),
        tileOwnerRoute: emptyResolver
      })
    ).toEqual({ connectionId: 'local', profile: 'omar' })

    expect(
      resolveSessionRpcOwner({
        routingSessionId: 'stored-omar',
        sessionOwnerHint: () => localProfileFixture,
        sessionRowOwner: () => ({ connectionId: 'homelab', profile: 'omar' }),
        tileOwnerRoute: emptyResolver
      })
    ).toEqual(localProfileFixture)
  })

  it('falls back through simple string profiles and yields undefined for empty data', () => {
    expect(
      resolveSessionRpcOwner({
        routingSessionId: 'stored-1',
        sessionOwnerHint: emptyResolver,
        sessionRowOwner: () => 'coder',
        tileOwnerRoute: emptyResolver
      })
    ).toBe('coder')

    expect(
      resolveSessionRpcOwner({
        routingSessionId: 'stored-1',
        sessionOwnerHint: emptyResolver,
        sessionRowOwner: () => '  ',
        tileOwnerRoute: emptyResolver
      })
    ).toBeUndefined()

    expect(
      resolveSessionRpcOwner({
        routingSessionId: 'stored-1',
        sessionOwnerHint: emptyResolver,
        sessionRowOwner: () => null,
        tileOwnerRoute: emptyResolver
      })
    ).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'
import { storedSessionIdForNotification } from './session-ids'

describe('storedSessionIdForNotification Translation Service', () => {
  it('accurately resolves runtime session identifier back to persistent stored session id', () => {
    const mappings = new Map([['persistent-session-uuid-1', 'active-gateway-runtime-id-1']])

    const resolved = storedSessionIdForNotification('active-gateway-runtime-id-1', mappings)
    expect(resolved).toBe('persistent-session-uuid-1')
  })

  it('preserves incoming session identifier when no mapping exists in the registry', () => {
    const mappings = new Map([['persistent-session-uuid-1', 'active-gateway-runtime-id-1']])

    const unresolved = storedSessionIdForNotification('unknown-external-id', mappings)
    expect(unresolved).toBe('unknown-external-id')
  })

  it('safely handles empty registry maps without transformation errors', () => {
    const emptyMap = new Map<string, string>()
    expect(storedSessionIdForNotification('runtime-query-id', emptyMap)).toBe('runtime-query-id')
  })

  it('correctly maps target session among multiple concurrent registrations', () => {
    const multiMap = new Map([
      ['session-alpha', 'runtime-alpha'],
      ['session-beta', 'runtime-beta'],
      ['session-gamma', 'runtime-gamma']
    ])

    expect(storedSessionIdForNotification('runtime-beta', multiMap)).toBe('session-beta')
  })

  it('never treats stored session keys as runtime values during lookup', () => {
    const registry = new Map([['session-primary', 'runtime-primary']])

    // The key should remain as-is since it is already a persistent stored id
    expect(storedSessionIdForNotification('session-primary', registry)).toBe('session-primary')
  })
})

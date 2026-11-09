import { describe, expect, it } from 'vitest'
import { resolveModelPickerOwner } from './model-picker-owner'

describe('resolveModelPickerOwner Route Resolver', () => {
  it('assigns picker ownership to focused tile owner when tile has keyboard focus', () => {
    expect(
      resolveModelPickerOwner({
        ambientConnectionId: 'connection-a',
        ambientProfile: 'profile-a',
        focusedStoredSessionId: 'stored-b',
        selectedStoredSessionId: 'stored-a',
        sessionTiles: [
          {
            ownerRoute: {
              connectionId: 'connection-b',
              profile: 'desktop-b',
              targetProfile: 'backend-b'
            },
            storedSessionId: 'stored-b'
          }
        ]
      })
    ).toEqual({
      connectionId: 'connection-b',
      profile: 'backend-b',
      route: {
        connectionId: 'connection-b',
        profile: 'desktop-b',
        targetProfile: 'backend-b'
      }
    })
  })

  it('defaults to ambient owner when the primary window session is focused', () => {
    expect(
      resolveModelPickerOwner({
        ambientConnectionId: 'connection-a',
        ambientProfile: 'profile-a',
        focusedStoredSessionId: 'stored-a',
        selectedStoredSessionId: 'stored-a',
        sessionTiles: []
      })
    ).toEqual({ connectionId: 'connection-a', profile: 'profile-a', route: undefined })
  })
})

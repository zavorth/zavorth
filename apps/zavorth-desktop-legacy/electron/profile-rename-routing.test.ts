import { describe, it, expect } from 'vitest'
import {
  prepareProfileRenameLifecycle,
  profileRenameFromRequest,
  type ProfileRenameLifecycleDeps,
  ProfileRenameCoordinator
} from './profile-rename-routing'

const MOCK_RENAME_REQUEST = {
  body: { new_name: 'renamed-profile' },
  method: 'PATCH',
  path: '/api/profiles/primary-profile'
}

function createLifecycleAuditDependencies(auditLog: string[]): ProfileRenameLifecycleDeps {
  return {
    isValidProfileName: profile => /^[a-z0-9][a-z0-9_-]{0,63}$/.test(profile),
    primaryProfileKey: () => 'primary-profile',
    reloadPrimaryWindow: () => auditLog.push('reload-primary-window'),
    restartPrimaryBackend: async () => {
      auditLog.push('restart-primary-backend')
    },
    teardownPoolBackendAndWait: async profile => {
      auditLog.push(`teardown-pool:${profile}`)
    },
    teardownPrimaryBackendAndWait: async () => {
      auditLog.push('teardown-primary')
    },
    writeActiveDesktopProfile: profile => {
      auditLog.push(`write-active:${profile}`)
    }
  }
}

describe('Profile Renaming Routing & Backend Transition Lifecycle', () => {
  it('parses structured JSON bodies and stringified JSON payloads', () => {
    expect(profileRenameFromRequest(MOCK_RENAME_REQUEST)).toEqual({
      newName: 'renamed-profile',
      oldName: 'primary-profile'
    })

    expect(
      profileRenameFromRequest({
        ...MOCK_RENAME_REQUEST,
        body: JSON.stringify({ new_name: 'String-Body' })
      })
    ).toEqual({
      newName: 'string-body',
      oldName: 'primary-profile'
    })
  })

  it('rejects forbidden, non-PATCH, and reserved profile operations', () => {
    expect(profileRenameFromRequest({ ...MOCK_RENAME_REQUEST, method: 'DELETE' })).toBeNull()
    expect(profileRenameFromRequest({ ...MOCK_RENAME_REQUEST, body: '{' })).toBeNull()
    expect(profileRenameFromRequest({ ...MOCK_RENAME_REQUEST, body: { new_name: 'default' } })).toBeNull()
    expect(profileRenameFromRequest({ ...MOCK_RENAME_REQUEST, path: '/api/profiles/default' })).toBeNull()
  })

  it('tears down isolated pool instance without interrupting primary desktop loop', async () => {
    const journal: string[] = []
    const lifecycle = await prepareProfileRenameLifecycle(
      { ...MOCK_RENAME_REQUEST, path: '/api/profiles/worker-profile' },
      createLifecycleAuditDependencies(journal)
    )

    expect(lifecycle).not.toBeNull()
    expect(lifecycle?.kind).toBe('pool')
    expect(journal).toEqual(['teardown-pool:worker-profile'])
  })
})

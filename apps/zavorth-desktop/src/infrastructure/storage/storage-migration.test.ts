import { beforeEach, describe, expect, it } from 'vitest'

import { migrateLegacyStorage, STORAGE_KEY_MAP } from './storage-migration'

describe('migrateLegacyStorage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('migrates exact key mappings and removes legacy entries', () => {
    window.localStorage.setItem('hermes.desktop.sessionTiles.v2', JSON.stringify({ active: 'session-1' }))
    window.localStorage.setItem('hermes.desktop.workspace-cwd', '/workspace/path')

    const result = migrateLegacyStorage()

    expect(result.migrated).toBe(2)
    expect(window.localStorage.getItem('hermes.desktop.sessionTiles.v2')).toBeNull()
    expect(window.localStorage.getItem('zavorth.canvas.session_matrix')).toBe(JSON.stringify({ active: 'session-1' }))
    expect(window.localStorage.getItem('zavorth.workspace.working_directory')).toBe('/workspace/path')
  })

  it('migrates dynamic prefixed keys correctly', () => {
    window.localStorage.setItem('hermes.transcript-tail.v2:session-99', '{"tail":"content"}')
    window.localStorage.setItem('hermes.desktop.lastSessionId.profile.dev', 'session-123')

    const result = migrateLegacyStorage()

    expect(result.migrated).toBe(2)
    expect(window.localStorage.getItem('hermes.transcript-tail.v2:session-99')).toBeNull()
    expect(window.localStorage.getItem('zavorth.ledger.transcript_tail:session-99')).toBe('{"tail":"content"}')
    expect(window.localStorage.getItem('zavorth.workspace.last_session_id.profile.dev')).toBe('session-123')
  })

  it('does nothing when storage is already clean', () => {
    window.localStorage.setItem('zavorth.canvas.session_matrix', JSON.stringify({ active: 'session-2' }))
    const result = migrateLegacyStorage()
    expect(result.migrated).toBe(0)
    expect(window.localStorage.getItem('zavorth.canvas.session_matrix')).toBe(JSON.stringify({ active: 'session-2' }))
  })
})

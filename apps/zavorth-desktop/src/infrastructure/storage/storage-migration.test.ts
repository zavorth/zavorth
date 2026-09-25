import { beforeEach, describe, expect, it } from 'vitest'

import { LEGACY_STORAGE_PREFIXES, migrateLegacyStorage, STORAGE_KEY_MAP } from './storage-migration'

describe('migrateLegacyStorage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('migrates exact key mappings and removes legacy entries', () => {
    const entries = Object.entries(STORAGE_KEY_MAP)
    const [legacyTilesKey, newTilesKey] = entries[0]!
    const [legacyCwdKey, newCwdKey] = entries[1]!
    window.localStorage.setItem(legacyTilesKey, JSON.stringify({ active: 'session-1' }))
    window.localStorage.setItem(legacyCwdKey, '/workspace/path')

    const result = migrateLegacyStorage()

    expect(result.migrated).toBe(2)
    expect(window.localStorage.getItem(legacyTilesKey)).toBeNull()
    expect(window.localStorage.getItem(newTilesKey)).toBe(JSON.stringify({ active: 'session-1' }))
    expect(window.localStorage.getItem(newCwdKey)).toBe('/workspace/path')
  })

  it('migrates dynamic prefixed keys correctly', () => {
    const legacyTailKey = `${LEGACY_STORAGE_PREFIXES.transcriptTail}session-99`
    const legacyProfileKey = `${LEGACY_STORAGE_PREFIXES.lastSessionId}dev`
    window.localStorage.setItem(legacyTailKey, '{"tail":"content"}')
    window.localStorage.setItem(legacyProfileKey, 'session-123')

    const result = migrateLegacyStorage()

    expect(result.migrated).toBe(2)
    expect(window.localStorage.getItem(legacyTailKey)).toBeNull()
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

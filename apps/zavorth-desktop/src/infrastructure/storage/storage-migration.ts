/**
 * Storage domain migration for Zavorth Desktop.
 *
 * Automatically migrates legacy local storage keys to canonical Zavorth semantic
 * domain keys on boot, ensuring zero data loss and persistent session lineage.
 */

export const STORAGE_KEY_MAP: Record<string, string> = {
  'hermes.desktop.sessionTiles.v2': 'zavorth.canvas.session_matrix',
  'hermes.desktop.workspace-cwd': 'zavorth.workspace.working_directory',
  'hermes.desktop.lastSessionId': 'zavorth.workspace.last_session_id',
  'hermes.desktop.lastRoute': 'zavorth.workspace.last_active_route',
  'hermes.desktop.hiddenStripTabs.v1': 'zavorth.workspace.hidden_strip_tabs',
  'hermes.desktop.titlebarAppActions': 'zavorth.workspace.titlebar_app_actions',
  'hermes.desktop.autoSpeakReplies': 'zavorth.voice.auto_speak_replies',
  'hermes-desktop-backend-themes-v1': 'zavorth.theme.backend_catalog',
  'hermes-desktop-theme-v2': 'zavorth.theme.active_preset',
  'hermes-boot-background': 'zavorth.theme.boot_background',
  'hermes-boot-color-scheme': 'zavorth.theme.boot_color_scheme',
  'hermes-desktop-user-themes-v1': 'zavorth.theme.user_presets'
}

export function migrateLegacyStorage(): { migrated: number } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { migrated: 0 }
  }

  let migrated = 0

  for (const [legacyKey, newKey] of Object.entries(STORAGE_KEY_MAP)) {
    const value = window.localStorage.getItem(legacyKey)
    if (value !== null) {
      if (window.localStorage.getItem(newKey) === null) {
        window.localStorage.setItem(newKey, value)
      }
      window.localStorage.removeItem(legacyKey)
      migrated++
    }
  }

  const allKeys = Object.keys(window.localStorage)
  for (const key of allKeys) {
    if (key.startsWith('hermes.transcript-tail.v2:')) {
      const suffix = key.slice('hermes.transcript-tail.v2:'.length)
      const newKey = `zavorth.ledger.transcript_tail:${suffix}`
      const value = window.localStorage.getItem(key)
      if (value !== null) {
        if (window.localStorage.getItem(newKey) === null) {
          window.localStorage.setItem(newKey, value)
        }
        window.localStorage.removeItem(key)
        migrated++
      }
    } else if (key.startsWith('hermes.desktop.lastSessionId.profile.')) {
      const suffix = key.slice('hermes.desktop.lastSessionId.profile.'.length)
      const newKey = `zavorth.workspace.last_session_id.profile.${suffix}`
      const value = window.localStorage.getItem(key)
      if (value !== null) {
        if (window.localStorage.getItem(newKey) === null) {
          window.localStorage.setItem(newKey, value)
        }
        window.localStorage.removeItem(key)
        migrated++
      }
    } else if (key.startsWith('hermes.desktop.lastRoute.profile.')) {
      const suffix = key.slice('hermes.desktop.lastRoute.profile.'.length)
      const newKey = `zavorth.workspace.last_active_route.profile.${suffix}`
      const value = window.localStorage.getItem(key)
      if (value !== null) {
        if (window.localStorage.getItem(newKey) === null) {
          window.localStorage.setItem(newKey, value)
        }
        window.localStorage.removeItem(key)
        migrated++
      }
    }
  }

  return { migrated }
}

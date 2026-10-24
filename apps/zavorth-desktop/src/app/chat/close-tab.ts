import { mainChatOccupied } from '@/app/open-session'
import { closeActiveTerminal } from '@/app/right-sidebar/terminal/terminals'
import { $workspaceIsPage } from '@/app/routes'
import { closeFocusedSessionTab, closeFocusedToolTab } from '@/components/pane-shell/tree/store'
import { isFocusWithin } from '@/lib/keybinds/combo'
import { requestFreshSession } from '@/store/profile'
import { $activeSessionId, $selectedStoredSessionId } from '@/store/session'
import { closeSessionTile, nextSessionTileForWorkspace } from '@/store/session-states'

export function closeWorkspaceTab(loadSessionIntoWorkspace?: (storedSessionId: string) => void): boolean {
  if (loadSessionIntoWorkspace) {
    const candidateTile = nextSessionTileForWorkspace()
    if (candidateTile) {
      closeSessionTile(candidateTile)
      loadSessionIntoWorkspace(candidateTile)
      return true
    }
  }

  if ($workspaceIsPage.get() || !mainChatOccupied($activeSessionId.get(), $selectedStoredSessionId.get())) {
    return false
  }

  requestFreshSession()
  return true
}

export function closeActiveTab(loadSessionIntoWorkspace?: (storedSessionId: string) => void): boolean {
  if (isFocusWithin('[data-terminal]')) {
    closeActiveTerminal()
    return true
  }

  if (closeFocusedSessionTab()) {
    return true
  }

  if (closeFocusedToolTab()) {
    return true
  }

  return closeWorkspaceTab(loadSessionIntoWorkspace)
}

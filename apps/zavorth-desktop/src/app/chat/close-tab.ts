import { mainChatOccupied } from '@/app/open-session'
import { closeActiveTerminal } from '@/app/right-sidebar/terminal/terminals'
import { $workspaceIsPage } from '@/app/routes'
import { closeFocusedSessionTab, closeFocusedToolTab } from '@/components/pane-shell/tree/store'
import { isFocusWithin } from '@/lib/keybinds/combo'
import { requestFreshSession } from '@/store/profile'
import { $activeSessionId, $selectedStoredSessionId } from '@/store/session'
import { closeSessionTile, nextSessionTileForWorkspace } from '@/store/session-states'

export interface ITabClosureHandler {
  canHandle(): boolean
  execute(): boolean
}

export class TabLifecycleCoordinator {
  public static closeWorkspaceTab(loadSessionIntoWorkspace?: (storedSessionId: string) => void): boolean {
    if (loadSessionIntoWorkspace) {
      const nextCandidateSessionId = nextSessionTileForWorkspace()
      if (nextCandidateSessionId) {
        closeSessionTile(nextCandidateSessionId)
        loadSessionIntoWorkspace(nextCandidateSessionId)
        return true
      }
    }

    const isFullPage = $workspaceIsPage.get()
    const isOccupied = mainChatOccupied($activeSessionId.get(), $selectedStoredSessionId.get())

    if (isFullPage || !isOccupied) {
      return false
    }

    requestFreshSession()
    return true
  }

  public static closeActiveTab(loadSessionIntoWorkspace?: (storedSessionId: string) => void): boolean {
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

    return this.closeWorkspaceTab(loadSessionIntoWorkspace)
  }
}

export const closeWorkspaceTab = (loadSessionIntoWorkspace?: (storedSessionId: string) => void): boolean =>
  TabLifecycleCoordinator.closeWorkspaceTab(loadSessionIntoWorkspace)

export const closeActiveTab = (loadSessionIntoWorkspace?: (storedSessionId: string) => void): boolean =>
  TabLifecycleCoordinator.closeActiveTab(loadSessionIntoWorkspace)

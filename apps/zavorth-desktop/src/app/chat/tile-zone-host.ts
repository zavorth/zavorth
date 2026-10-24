import { findGroup } from '@/components/pane-shell/tree/model'
import { $layoutTree, isMainStripPane, isSessionStripPane } from '@/components/pane-shell/tree/store'

export function tileZoneHost(groupId: string): { chat: boolean; pane: string } | null {
  const currentTree = $layoutTree.get()
  const matchingPanes = currentTree ? (findGroup(currentTree, groupId)?.panes ?? []) : []
  const resolvedPane = matchingPanes.find(isSessionStripPane) ?? matchingPanes.find(isMainStripPane)

  return resolvedPane
    ? {
        chat: matchingPanes.some(isSessionStripPane),
        pane: resolvedPane
      }
    : null
}

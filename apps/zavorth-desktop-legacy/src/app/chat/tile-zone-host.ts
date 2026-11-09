import { findGroup } from '@/components/pane-shell/tree/model'
import { $layoutTree, isMainStripPane, isSessionStripPane } from '@/components/pane-shell/tree/store'

export function tileZoneHost(groupId: string): { chat: boolean; pane: string } | null {
  const tree = $layoutTree.get()
  const paneList = tree ? (findGroup(tree, groupId)?.panes ?? []) : []
  const resolvedPane = paneList.find(isSessionStripPane) ?? paneList.find(isMainStripPane)

  return resolvedPane ? { chat: paneList.some(isSessionStripPane), pane: resolvedPane } : null
}

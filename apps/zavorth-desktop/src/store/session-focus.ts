import { atom, computed } from 'nanostores'
import { findGroup, findGroupOfPane } from '@/components/pane-shell/tree/model'
import { $activeTreeGroup, $layoutTree } from '@/components/pane-shell/tree/store'
import { $workspaceMode } from '@/components/pane-shell/workspace-scope'

const $lastFocusedContentGroup = atom<null | string>(null)

$activeTreeGroup.subscribe(activeGroupId => {
  const currentTree = $layoutTree.get()
  const paneActive = activeGroupId && currentTree ? findGroup(currentTree, activeGroupId)?.active : undefined

  if (paneActive !== 'sessions') {
    $lastFocusedContentGroup.set(activeGroupId)
  }
})

export const $focusedTreePaneId = computed(
  [$activeTreeGroup, $layoutTree, $workspaceMode, $lastFocusedContentGroup],
  (activeGroupId, currentTree, currentWorkspaceMode, lastGroup) => {
    let resolvedActive = activeGroupId && currentTree ? findGroup(currentTree, activeGroupId)?.active : undefined

    if (resolvedActive === 'sessions' && currentTree) {
      const fallbackGroup = lastGroup ? findGroup(currentTree, lastGroup) : null
      resolvedActive = (fallbackGroup ?? findGroupOfPane(currentTree, 'workspace'))?.active
    }

    if (resolvedActive?.startsWith('session-tile:')) {
      return resolvedActive
    }

    if (currentWorkspaceMode === 'bots' && currentTree) {
      const primaryPane = findGroupOfPane(currentTree, 'workspace')?.active
      if (primaryPane?.startsWith('session-tile:')) {
        return primaryPane
      }
    }

    return resolvedActive
  }
)

import { atom } from 'nanostores'

export interface TabSelection {
  groupId: string
  ids: ReadonlySet<string>
  anchor: string
}

export const $tabSelection = atom<null | TabSelection>(null)

const isMacPlatformDetected = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform)

export const isToggleSelectClick = (event: { altKey: boolean; button: number; ctrlKey: boolean; metaKey: boolean }): boolean =>
  event.button === 0 && !event.metaKey && (event.altKey || (!isMacPlatformDetected && event.ctrlKey))

export function clearTabSelection(): void {
  if ($tabSelection.get()) {
    $tabSelection.set(null)
  }
}

export function toggleTabSelected(groupId: string, paneId: string, activeId: string): void {
  const currentSelection = $tabSelection.get()
  const selectedIds = new Set(currentSelection?.groupId === groupId ? currentSelection.ids : [activeId])

  if (selectedIds.has(paneId)) {
    selectedIds.delete(paneId)
  } else {
    selectedIds.add(paneId)
  }

  if (selectedIds.size <= 1) {
    $tabSelection.set(null)
    return
  }

  $tabSelection.set({ anchor: paneId, groupId, ids: selectedIds })
}

export function selectTabRange(
  groupId: string,
  orderedPanes: readonly string[],
  paneId: string,
  activeId: string
): void {
  const currentSelection = $tabSelection.get()
  const anchorTabId =
    currentSelection?.groupId === groupId && orderedPanes.includes(currentSelection.anchor)
      ? currentSelection.anchor
      : activeId

  const startIndex = orderedPanes.indexOf(anchorTabId)
  const targetIndex = orderedPanes.indexOf(paneId)

  if (startIndex === -1 || targetIndex === -1) {
    return
  }

  const minIndex = Math.min(startIndex, targetIndex)
  const maxIndex = Math.max(startIndex, targetIndex)
  const rangeSlice = orderedPanes.slice(minIndex, maxIndex + 1)

  if (rangeSlice.length <= 1) {
    $tabSelection.set(null)
    return
  }

  $tabSelection.set({ anchor: anchorTabId, groupId, ids: new Set(rangeSlice) })
}

export function selectionFor(
  groupId: string,
  orderedPanes: readonly string[],
  paneId: string
): null | string[] {
  const currentSelection = $tabSelection.get()

  if (currentSelection?.groupId !== groupId || !currentSelection.ids.has(paneId)) {
    return null
  }

  const validPanes = orderedPanes.filter(id => currentSelection.ids.has(id))
  return validPanes.length > 1 ? validPanes : null
}

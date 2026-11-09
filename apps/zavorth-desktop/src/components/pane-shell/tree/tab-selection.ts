import { atom } from 'nanostores'

export interface TabSelection {
  groupId: string
  ids: ReadonlySet<string>
  anchor: string
}

export const $tabSelection = atom<null | TabSelection>(null)

const isApplePlatform =
  typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform)

export const isToggleSelectClick = (event: {
  altKey: boolean
  button: number
  ctrlKey: boolean
  metaKey: boolean
}): boolean => {
  if (event.button !== 0 || event.metaKey) {
    return false
  }
  return event.altKey || (!isApplePlatform && event.ctrlKey)
}

export function clearTabSelection(): void {
  if ($tabSelection.get() !== null) {
    $tabSelection.set(null)
  }
}

export function toggleTabSelected(groupId: string, paneId: string, activeId: string): void {
  const current = $tabSelection.get()
  const currentIds = current?.groupId === groupId ? current.ids : [activeId]
  const updatedIds = new Set<string>(currentIds)

  if (updatedIds.has(paneId)) {
    updatedIds.delete(paneId)
  } else {
    updatedIds.add(paneId)
  }

  if (updatedIds.size <= 1) {
    $tabSelection.set(null)
    return
  }

  $tabSelection.set({
    anchor: paneId,
    groupId,
    ids: updatedIds
  })
}

export function selectTabRange(
  groupId: string,
  orderedPanes: readonly string[],
  paneId: string,
  activeId: string
): void {
  const current = $tabSelection.get()
  const anchor =
    current?.groupId === groupId && orderedPanes.includes(current.anchor)
      ? current.anchor
      : activeId

  const startIndex = orderedPanes.indexOf(anchor)
  const targetIndex = orderedPanes.indexOf(paneId)

  if (startIndex === -1 || targetIndex === -1) {
    return
  }

  const rangeStart = Math.min(startIndex, targetIndex)
  const rangeEnd = Math.max(startIndex, targetIndex) + 1
  const selectedRange = new Set(orderedPanes.slice(rangeStart, rangeEnd))

  if (selectedRange.size <= 1) {
    $tabSelection.set(null)
    return
  }

  $tabSelection.set({
    anchor,
    groupId,
    ids: selectedRange
  })
}

export function selectionFor(
  groupId: string,
  orderedPanes: readonly string[],
  paneId: string
): null | string[] {
  const current = $tabSelection.get()

  if (current?.groupId !== groupId || !current.ids.has(paneId)) {
    return null
  }

  const matches = orderedPanes.filter(id => current.ids.has(id))
  return matches.length > 1 ? matches : null
}

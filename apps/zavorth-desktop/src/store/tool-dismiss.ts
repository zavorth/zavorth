import { atom, computed, type ReadableAtom } from 'nanostores'

type DismissedToolRows = Record<string, true>

export const $dismissedToolRows = atom<DismissedToolRows>({})

const memoizedDismissedAtoms = new Map<string, ReadableAtom<boolean>>()

export function $toolRowDismissed(toolId: string): ReadableAtom<boolean> {
  let existingAtom = memoizedDismissedAtoms.get(toolId)

  if (!existingAtom) {
    existingAtom = computed($dismissedToolRows, rows => Boolean(rows[toolId]))
    memoizedDismissedAtoms.set(toolId, existingAtom)
  }

  return existingAtom
}

export function dismissToolRow(toolId: string): void {
  if (!toolId || $dismissedToolRows.get()[toolId]) {
    return
  }

  $dismissedToolRows.set({ ...$dismissedToolRows.get(), [toolId]: true })
}

export function clearDismissedToolRows(): void {
  if (Object.keys($dismissedToolRows.get()).length === 0) {
    return
  }

  $dismissedToolRows.set({})
}

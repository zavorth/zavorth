import { atom, computed, type ReadableAtom, type WritableAtom } from 'nanostores'

export type DismissedToolRows = Record<string, true>

export class ToolRowDismissalCoordinator {
  private readonly storeAtom: WritableAtom<DismissedToolRows>
  private readonly atomCache = new Map<string, ReadableAtom<boolean>>()

  constructor(storeAtom: WritableAtom<DismissedToolRows>) {
    this.storeAtom = storeAtom
  }

  public getRowDismissedAtom(rowId: string): ReadableAtom<boolean> {
    let existingAtom = this.atomCache.get(rowId)
    if (!existingAtom) {
      existingAtom = computed(this.storeAtom, mapping => Boolean(mapping[rowId]))
      this.atomCache.set(rowId, existingAtom)
    }
    return existingAtom
  }

  public markDismissed(rowId: string): void {
    if (!rowId) {
      return
    }
    const current = this.storeAtom.get()
    if (current[rowId]) {
      return
    }

    this.storeAtom.set({
      ...current,
      [rowId]: true
    })
  }

  public resetAll(): void {
    if (Object.keys(this.storeAtom.get()).length === 0) {
      return
    }
    this.storeAtom.set({})
  }
}

export const $dismissedToolRows = atom<DismissedToolRows>({})

const defaultDismissalCoordinator = new ToolRowDismissalCoordinator($dismissedToolRows)

export function $toolRowDismissed(id: string): ReadableAtom<boolean> {
  return defaultDismissalCoordinator.getRowDismissedAtom(id)
}

export function dismissToolRow(id: string): void {
  defaultDismissalCoordinator.markDismissed(id)
}

export function clearDismissedToolRows(): void {
  defaultDismissalCoordinator.resetAll()
}

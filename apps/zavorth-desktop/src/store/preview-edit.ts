import { atom, type WritableAtom } from 'nanostores'

export class PreviewEditTrackingCoordinator {
  private readonly storeAtom: WritableAtom<Record<string, true>>

  constructor(storeAtom: WritableAtom<Record<string, true>>) {
    this.storeAtom = storeAtom
  }

  public updateDirtyState(targetUrl: string, isDirty: boolean): void {
    if (!targetUrl) {
      return
    }

    const currentMap = this.storeAtom.get()
    const currentlyDirty = Boolean(currentMap[targetUrl])

    if (isDirty === currentlyDirty) {
      return
    }

    if (isDirty) {
      this.storeAtom.set({ ...currentMap, [targetUrl]: true })
      return
    }

    const nextMap = { ...currentMap }
    delete nextMap[targetUrl]
    this.storeAtom.set(nextMap)
  }
}

export const $dirtyPreviewUrls = atom<Record<string, true>>({})

const defaultTrackingCoordinator = new PreviewEditTrackingCoordinator($dirtyPreviewUrls)

export function setPreviewDirty(url: string, dirty: boolean): void {
  defaultTrackingCoordinator.updateDirtyState(url, dirty)
}

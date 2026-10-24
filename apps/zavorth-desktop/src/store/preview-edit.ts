import { atom } from 'nanostores'

export const $dirtyPreviewUrls = atom<Record<string, true>>({})

export function setPreviewDirty(targetUrl: string, isModified: boolean): void {
  if (!targetUrl) {
    return
  }

  const currentMap = $dirtyPreviewUrls.get()
  const currentlyDirty = Boolean(currentMap[targetUrl])

  if (isModified === currentlyDirty) {
    return
  }

  if (isModified) {
    $dirtyPreviewUrls.set({ ...currentMap, [targetUrl]: true })
    return
  }

  const updatedMap = { ...currentMap }
  delete updatedMap[targetUrl]
  $dirtyPreviewUrls.set(updatedMap)
}

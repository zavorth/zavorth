import { atom } from 'nanostores'
import { previewName } from '@/lib/preview-targets'

export interface PreviewArtifact {
  cwd: string
  id: string
  label: string
  target: string
}

const MAXIMUM_PREVIEWS_PER_SESSION = 4

export const $previewStatusBySession = atom<Record<string, PreviewArtifact[]>>({})

function persistPreviews(sessionId: string, itemsCollection: PreviewArtifact[]): void {
  const currentStore = $previewStatusBySession.get()

  if (itemsCollection.length === 0) {
    if (!currentStore[sessionId]) {
      return
    }

    const nextStore = { ...currentStore }
    delete nextStore[sessionId]
    $previewStatusBySession.set(nextStore)
    return
  }

  $previewStatusBySession.set({ ...currentStore, [sessionId]: itemsCollection })
}

export function recordPreviewArtifact(sessionId: string, targetPath: string, workingDirectory: string): void {
  const cleanTarget = targetPath.trim()

  if (!sessionId || !cleanTarget) {
    return
  }

  const existingItems = $previewStatusBySession.get()[sessionId] ?? []

  if (existingItems.some(item => item.id === cleanTarget)) {
    return
  }

  const newItem: PreviewArtifact = {
    cwd: workingDirectory,
    id: cleanTarget,
    label: previewName(cleanTarget),
    target: cleanTarget
  }

  persistPreviews(sessionId, [...existingItems, newItem].slice(-MAXIMUM_PREVIEWS_PER_SESSION))
}

export function dismissPreviewArtifact(sessionId: string, artifactId: string): void {
  const existingList = $previewStatusBySession.get()[sessionId]

  if (existingList) {
    persistPreviews(sessionId, existingList.filter(item => item.id !== artifactId))
  }
}

export function clearPreviewArtifacts(sessionId: string): void {
  persistPreviews(sessionId, [])
}

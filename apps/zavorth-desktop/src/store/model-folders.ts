import { atom, computed } from 'nanostores'

export interface ModelFolder {
  id: string
  name: string
  description?: string
  icon?: string
  color?: string
  modelIds: string[]
  order: number
  isDefault?: boolean
  createdAt: string
  updatedAt: string
}

export const $modelFolders = atom<ModelFolder[]>([])
export const $selectedFolderId = atom<string | null>(null)
export const $isFoldersLoading = atom<boolean>(false)

export const $selectedFolder = computed(
  [$modelFolders, $selectedFolderId],
  (folders, id) => {
    if (!id) return null
    return folders.find(f => f.id === id) ?? null
  }
)

export async function loadModelFolders(): Promise<void> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.modelFolders?.list) {
    return
  }

  $isFoldersLoading.set(true)
  try {
    const res = await window.zavorthDesktop.modelFolders.list()
    if (res.ok && Array.isArray(res.folders)) {
      $modelFolders.set(res.folders)
      if (!$selectedFolderId.get() && res.folders.length > 0) {
        $selectedFolderId.set(res.folders[0].id)
      }
    }
  } catch {
    // Non-fatal
  } finally {
    $isFoldersLoading.set(false)
  }
}

export async function saveModelFolder(folder: {
  id?: string
  name: string
  description?: string
  icon?: string
  color?: string
  modelIds?: string[]
  order?: number
  isDefault?: boolean
}): Promise<ModelFolder | null> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.modelFolders?.save) {
    return null
  }

  try {
    const res = await window.zavorthDesktop.modelFolders.save({ folder })
    if (res.ok && res.folder) {
      const current = $modelFolders.get()
      const index = current.findIndex(f => f.id === res.folder!.id)
      if (index >= 0) {
        const updated = [...current]
        updated[index] = res.folder
        $modelFolders.set(updated)
      } else {
        $modelFolders.set([...current, res.folder])
      }
      return res.folder
    }
  } catch {
    // Non-fatal
  }
  return null
}

export async function deleteModelFolder(id: string): Promise<boolean> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.modelFolders?.delete) {
    return false
  }

  try {
    const res = await window.zavorthDesktop.modelFolders.delete({ id })
    if (res.ok) {
      const remaining = $modelFolders.get().filter(f => f.id !== id)
      $modelFolders.set(remaining)
      if ($selectedFolderId.get() === id) {
        $selectedFolderId.set(remaining.length > 0 ? remaining[0].id : null)
      }
      return true
    }
  } catch {
    // Non-fatal
  }
  return false
}

export async function assignModelToFolder(folderId: string, modelId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.modelFolders?.assignModel) {
    return false
  }

  try {
    const res = await window.zavorthDesktop.modelFolders.assignModel({ folderId, modelId })
    if (res.ok && res.folder) {
      const current = $modelFolders.get()
      const index = current.findIndex(f => f.id === folderId)
      if (index >= 0) {
        const updated = [...current]
        updated[index] = res.folder
        $modelFolders.set(updated)
      }
      return true
    }
  } catch {
    // Non-fatal
  }
  return false
}

export async function unassignModelFromFolder(folderId: string, modelId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.modelFolders?.unassignModel) {
    return false
  }

  try {
    const res = await window.zavorthDesktop.modelFolders.unassignModel({ folderId, modelId })
    if (res.ok && res.folder) {
      const current = $modelFolders.get()
      const index = current.findIndex(f => f.id === folderId)
      if (index >= 0) {
        const updated = [...current]
        updated[index] = res.folder
        $modelFolders.set(updated)
      }
      return true
    }
  } catch {
    // Non-fatal
  }
  return false
}

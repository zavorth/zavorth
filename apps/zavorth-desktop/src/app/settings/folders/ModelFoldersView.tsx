import { useStore } from '@nanostores/react'
import type { FC, FormEvent } from 'react'
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import {
  $modelFolders,
  $selectedFolder,
  $selectedFolderId,
  assignModelToFolder,
  deleteModelFolder,
  loadModelFolders,
  saveModelFolder,
  unassignModelFromFolder,
  type ModelFolder
} from '@/store/model-folders'

export const ModelFoldersView: FC = () => {
  const { t } = useI18n()
  const folders = useStore($modelFolders)
  const selectedFolderId = useStore($selectedFolderId)
  const selectedFolder = useStore($selectedFolder)

  const [newModelInput, setNewModelInput] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [newFolderDesc, setNewFolderDesc] = useState('')
  const [newFolderColor, setNewFolderColor] = useState('emerald')
  const [newFolderIcon, setNewFolderIcon] = useState('folder')

  useEffect(() => {
    void loadModelFolders()
  }, [])

  const handleAddCustomFolder = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!newFolderName.trim()) return

    const res = await saveModelFolder({
      name: newFolderName.trim(),
      description: newFolderDesc.trim() || undefined,
      color: newFolderColor,
      icon: newFolderIcon,
      modelIds: []
    })

    if (res) {
      $selectedFolderId.set(res.id)
      setNewFolderName('')
      setNewFolderDesc('')
      setShowCreateModal(false)
    }
  }

  const handleAssignModel = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!selectedFolder || !newModelInput.trim()) return

    const success = await assignModelToFolder(selectedFolder.id, newModelInput.trim())
    if (success) {
      setNewModelInput('')
    }
  }

  const getColorClass = (color?: string) => {
    switch (color) {
      case 'amber':
        return 'text-amber-500 border-amber-500/30 bg-amber-500/10'
      case 'indigo':
        return 'text-indigo-400 border-indigo-500/30 bg-indigo-500/10'
      case 'rose':
        return 'text-rose-400 border-rose-500/30 bg-rose-500/10'
      case 'sky':
        return 'text-sky-400 border-sky-500/30 bg-sky-500/10'
      case 'emerald':
      default:
        return 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
    }
  }

  return (
    <div className="flex flex-col gap-5 p-6 font-sans">
      {/* Header and Create Button */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-(--ui-stroke-secondary)">
        <div>
          <h2 className="text-base font-semibold text-(--ui-text-primary) flex items-center gap-2">
            <Codicon name="folder-library" size="1.1rem" className="text-primary" />
            <span>{t.folders?.title ?? 'Declarative Model Folders'}</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t.folders?.description ?? 'Organize AI models into smart categories and workflows for fast profile-based routing.'}
          </p>
        </div>

        <Button
          onClick={() => setShowCreateModal(true)}
          size="sm"
          className="gap-1.5 shrink-0 shadow-sm"
        >
          <Codicon name="new-folder" size="0.875rem" />
          <span>{t.folders?.createFolder ?? 'New Folder'}</span>
        </Button>
      </div>

      {/* Main Grid: Folders on Left, Selected Details on Right */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Folder List Column */}
        <div className="md:col-span-5 flex flex-col gap-2">
          {folders.map(folder => {
            const isSelected = folder.id === selectedFolderId
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => $selectedFolderId.set(folder.id)}
                className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-primary/50 bg-primary/10 shadow-xs'
                    : 'border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) hover:border-(--ui-stroke-secondary)/80 hover:bg-muted/30'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`size-8 rounded-lg border flex items-center justify-center shrink-0 ${getColorClass(
                      folder.color
                    )}`}
                  >
                    <Codicon name={folder.icon || 'folder'} size="0.9rem" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-semibold text-xs text-(--ui-text-primary) truncate">
                      {folder.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground truncate">
                      {folder.description || `${folder.modelIds.length} models`}
                    </span>
                  </div>
                </div>

                <Badge variant={isSelected ? 'solid' : 'muted'} size="xs" className="shrink-0 ml-2">
                  {folder.modelIds.length}
                </Badge>
              </button>
            )
          })}
        </div>

        {/* Folder Details & Model Assignment Column */}
        <div className="md:col-span-7 flex flex-col gap-4 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-5 shadow-sm">
          {selectedFolder ? (
            <>
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-(--ui-stroke-secondary)/60">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`size-7 rounded-md border flex items-center justify-center shrink-0 ${getColorClass(
                      selectedFolder.color
                    )}`}
                  >
                    <Codicon name={selectedFolder.icon || 'folder'} size="0.875rem" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-semibold text-sm text-(--ui-text-primary)">
                      {selectedFolder.name}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {selectedFolder.description}
                    </span>
                  </div>
                </div>

                {!selectedFolder.isDefault && (
                  <Button
                    variant="destructive"
                    size="xs"
                    onClick={() => void deleteModelFolder(selectedFolder.id)}
                    className="gap-1"
                  >
                    <Codicon name="trash" size="0.75rem" />
                    <span>{t.folders?.delete ?? 'Delete'}</span>
                  </Button>
                )}
              </div>

              {/* Models inside this folder */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-(--ui-text-secondary) flex items-center justify-between">
                  <span>{t.folders?.assignedModels ?? 'Assigned Models'}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {selectedFolder.modelIds.length} models
                  </span>
                </span>

                <div className="flex flex-wrap gap-2 min-h-20 p-3 rounded-lg border border-(--ui-stroke-secondary)/60 bg-muted/20">
                  {selectedFolder.modelIds.length === 0 ? (
                    <span className="text-xs text-muted-foreground m-auto">
                      {t.folders?.noModelsAssigned ?? 'No models assigned to this folder yet.'}
                    </span>
                  ) : (
                    selectedFolder.modelIds.map(modelId => (
                      <div
                        key={modelId}
                        className="inline-flex items-center gap-1.5 rounded-full border border-(--ui-stroke-secondary) bg-background/80 px-2.5 py-1 text-xs font-mono text-(--ui-text-primary) shadow-2xs"
                      >
                        <span>{modelId}</span>
                        <button
                          type="button"
                          onClick={() => void unassignModelFromFolder(selectedFolder.id, modelId)}
                          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                          title="Remove model from folder"
                        >
                          <Codicon name="close" size="0.65rem" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Add Model Form */}
              <form onSubmit={handleAssignModel} className="flex gap-2 pt-2">
                <input
                  type="text"
                  placeholder={t.folders?.modelPlaceholder ?? 'e.g. gpt-4o, claude-3-5-sonnet, gemini-2.0-flash'}
                  value={newModelInput}
                  onChange={e => setNewModelInput(e.target.value)}
                  className="flex-1 h-8 rounded-md border border-(--ui-stroke-secondary) bg-(--ui-bg-quaternary) px-3 font-mono text-xs text-(--ui-text-primary) placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40"
                />
                <Button type="submit" size="sm" className="gap-1 shrink-0">
                  <Codicon name="add" size="0.75rem" />
                  <span>{t.folders?.addModel ?? 'Add Model'}</span>
                </Button>
              </form>
            </>
          ) : (
            <div className="p-12 text-center text-xs text-muted-foreground">
              {t.folders?.selectFolder ?? 'Select a model folder to inspect or manage its assigned models.'}
            </div>
          )}
        </div>
      </div>

      {/* Create New Folder Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-100">
          <div className="w-full max-w-md rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-(--ui-stroke-secondary)/60">
              <span className="font-semibold text-sm text-(--ui-text-primary)">
                {t.folders?.createFolder ?? 'Create New Model Folder'}
              </span>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Codicon name="close" size="0.75rem" />
              </button>
            </div>

            <form onSubmit={handleAddCustomFolder} className="mt-4 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-(--ui-text-secondary)">
                  {t.folders?.folderName ?? 'Folder Name'}
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Creative Writing, Fast Coding"
                  value={newFolderName}
                  onChange={e => setNewFolderName(e.target.value)}
                  className="h-8 rounded-md border border-(--ui-stroke-secondary) bg-(--ui-bg-quaternary) px-3 text-xs text-(--ui-text-primary) focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-(--ui-text-secondary)">
                  {t.folders?.folderDescription ?? 'Description (Optional)'}
                </label>
                <input
                  type="text"
                  placeholder="Purpose or profile guidelines..."
                  value={newFolderDesc}
                  onChange={e => setNewFolderDesc(e.target.value)}
                  className="h-8 rounded-md border border-(--ui-stroke-secondary) bg-(--ui-bg-quaternary) px-3 text-xs text-(--ui-text-primary) focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-(--ui-text-secondary)">
                  {t.folders?.accentColor ?? 'Accent Color'}
                </label>
                <div className="flex gap-2 pt-1">
                  {(['emerald', 'amber', 'indigo', 'rose', 'sky'] as const).map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewFolderColor(c)}
                      className={`size-6 rounded-full border-2 transition-transform cursor-pointer ${
                        newFolderColor === c ? 'scale-110 border-white' : 'border-transparent'
                      }`}
                      style={{
                        backgroundColor:
                          c === 'emerald'
                            ? '#10b981'
                            : c === 'amber'
                              ? '#f59e0b'
                              : c === 'indigo'
                                ? '#6366f1'
                                : c === 'rose'
                                  ? '#f43f5e'
                                  : '#0ea5e9'
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-end gap-2 pt-3 border-t border-(--ui-stroke-secondary)/60">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCreateModal(false)}
                >
                  {t.folders?.cancel ?? 'Cancel'}
                </Button>
                <Button type="submit" size="sm" className="gap-1">
                  <Codicon name="check" size="0.75rem" />
                  <span>{t.folders?.saveFolder ?? 'Create'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

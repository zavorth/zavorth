import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import type { NewSessionPlacement } from '@/app/chat/new-session-drag'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { GenerateButton } from '@/components/ui/generate-button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { isSubmitEnter } from '@/lib/ime'
import { type ProjectIdeaTemplate, randomIdeaTemplates } from '@/lib/project-idea-templates'
import { cn } from '@/lib/utils'
import { notifyError } from '@/store/notifications'
import {
  $newProjectDropPlacement,
  $projectDialog,
  addProjectFolder,
  clearNewProjectDropPlacement,
  closeProjectDialog,
  createProject,
  generateProjectIdea,
  pickProjectFolder,
  renameProject
} from '@/store/projects'

export function ProjectDialog(): ReactElement {
  const { t } = useI18n()
  const projectTranslations = t.sidebar.projects
  const dialogState = useStore($projectDialog)
  const isDialogOpen = dialogState !== null
  const currentMode = dialogState?.mode ?? 'create'

  const [projectName, setProjectName] = useState('')
  const [projectFolders, setProjectFolders] = useState<string[]>([])
  const [projectIdea, setProjectIdea] = useState('')
  const [ideaTemplates, setIdeaTemplates] = useState<ProjectIdeaTemplate[]>([])
  const [isGeneratingIdea, setIsGeneratingIdea] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const nameInputRef = useRef<HTMLInputElement>(null)

  let activeDropPlacement: NewSessionPlacement | undefined

  if (isDialogOpen) {
    activeDropPlacement = $newProjectDropPlacement.get() ?? undefined
  }

  useEffect(() => {
    if (!isDialogOpen) {
      clearNewProjectDropPlacement()
    }
  }, [isDialogOpen])

  useEffect(() => {
    if (isDialogOpen) {
      setProjectName(dialogState?.name ?? '')
      setProjectFolders([])
      setProjectIdea('')
      setIdeaTemplates(randomIdeaTemplates())
      setIsGeneratingIdea(false)
      setIsSubmitting(false)

      if (currentMode !== 'add-folder') {
        window.setTimeout(() => nameInputRef.current?.select(), 0)
      }
    }
  }, [isDialogOpen, currentMode, dialogState?.name])

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      closeProjectDialog()
    }
  }

  const executeSubmitFlow = async (operation: () => Promise<unknown>, onSuccess?: () => void) => {
    if (isSubmitting) {
      return
    }

    setIsSubmitting(true)

    try {
      await operation()
      onSuccess?.()
      closeProjectDialog()
    } catch (err) {
      notifyError(err, projectTranslations.createFailed)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePickDirectory = async () => {
    try {
      const selectedDirectory = await pickProjectFolder()
      if (!selectedDirectory) {
        return
      }

      const activeProjectId = dialogState?.projectId

      if (currentMode === 'add-folder' && activeProjectId) {
        await executeSubmitFlow(() => addProjectFolder(activeProjectId, selectedDirectory))
        return
      }

      setProjectFolders(previous =>
        previous.includes(selectedDirectory) ? previous : [...previous, selectedDirectory]
      )
    } catch (err) {
      notifyError(err, projectTranslations.createFailed)
    }
  }

  const handlePrimarySubmit = async () => {
    const trimmedProjectName = projectName.trim()
    const targetProjectId = dialogState?.projectId

    if (currentMode === 'rename' && targetProjectId) {
      if (trimmedProjectName) {
        await executeSubmitFlow(() => renameProject(targetProjectId, trimmedProjectName))
      }
      return
    }

    if (currentMode === 'create' && trimmedProjectName && projectFolders.length > 0) {
      await executeSubmitFlow(
        () =>
          createProject({
            dropPlacement: activeDropPlacement,
            folders: projectFolders,
            idea: projectIdea.trim() || undefined,
            name: trimmedProjectName,
            use: true
          }),
        clearNewProjectDropPlacement
      )
    }
  }

  const handleGenerateProjectIdea = async () => {
    if (isGeneratingIdea) {
      return
    }

    setIsGeneratingIdea(true)

    try {
      const generatedIdeaText = await generateProjectIdea(projectName)
      if (generatedIdeaText) {
        setProjectIdea(generatedIdeaText)
      }
    } finally {
      setIsGeneratingIdea(false)
    }
  }

  const dialogTitleText =
    currentMode === 'rename'
      ? projectTranslations.renameTitle
      : currentMode === 'add-folder'
        ? projectTranslations.addFolderTitle
        : projectTranslations.createTitle

  return (
    <Dialog onOpenChange={handleOpenChange} open={isDialogOpen}>
      <DialogContent className="max-w-md" onInteractOutside={event => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{dialogTitleText}</DialogTitle>
          {currentMode === 'create' && (
            <DialogDescription>{projectTranslations.createDesc}</DialogDescription>
          )}
        </DialogHeader>

        {currentMode !== 'add-folder' && (
          <Input
            autoFocus
            disabled={isSubmitting}
            onChange={event => setProjectName(event.target.value)}
            onKeyDown={event => {
              if (isSubmitEnter(event)) {
                event.preventDefault()
                void handlePrimarySubmit()
              } else if (event.key === 'Escape') {
                handleOpenChange(false)
              }
            }}
            placeholder={projectTranslations.namePlaceholder}
            ref={nameInputRef}
            value={projectName}
          />
        )}

        {currentMode === 'create' && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[0.6875rem] font-medium text-(--ui-text-tertiary)">
              {projectTranslations.foldersLabel}
            </span>
            {projectFolders.length === 0 ? (
              <span className="text-[0.75rem] text-(--ui-text-quaternary)">
                {projectTranslations.noFolders}
              </span>
            ) : (
              <ul className="flex flex-col gap-1">
                {projectFolders.map((folderPath, folderIdx) => (
                  <li
                    className={cn(
                      'flex items-center gap-2 rounded-md bg-(--ui-control-hover-background) px-2 py-1 text-[0.75rem]'
                    )}
                    key={folderPath}
                  >
                    <Codicon className="shrink-0 text-(--ui-text-tertiary)" name="folder" size="0.75rem" />
                    <span className="min-w-0 flex-1 truncate" title={folderPath}>
                      {folderPath}
                    </span>
                    {folderIdx === 0 && (
                      <span className="shrink-0 text-[0.625rem] uppercase text-(--ui-text-quaternary)">
                        {projectTranslations.primaryBadge}
                      </span>
                    )}
                    <Tip label={projectTranslations.removeFolder}>
                      <Button
                        aria-label={projectTranslations.removeFolder}
                        className="size-5 shrink-0 text-(--ui-text-quaternary) hover:text-foreground"
                        onClick={() => setProjectFolders(previous => previous.filter(f => f !== folderPath))}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <Codicon name="close" size="0.75rem" />
                      </Button>
                    </Tip>
                  </li>
                ))}
              </ul>
            )}
            <Button
              className="self-start"
              disabled={isSubmitting}
              onClick={() => void handlePickDirectory()}
              size="sm"
              type="button"
              variant="ghost"
            >
              <Codicon name="add" size="0.75rem" />
              {projectTranslations.addFolder}
            </Button>
          </div>
        )}

        {currentMode === 'create' && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[0.6875rem] font-medium text-(--ui-text-tertiary)">
              {projectTranslations.ideaLabel}
            </span>
            <div className="relative">
              <Textarea
                className="min-h-20 pr-8 text-[0.8125rem]"
                disabled={isSubmitting}
                onChange={event => setProjectIdea(event.target.value)}
                placeholder={projectTranslations.ideaPlaceholder}
                value={projectIdea}
              />
              <GenerateButton
                className="absolute top-1 right-1"
                disabled={isSubmitting}
                generating={isGeneratingIdea}
                generatingLabel={projectTranslations.ideaGenerating}
                label={projectTranslations.ideaGenerate}
                onGenerate={() => void handleGenerateProjectIdea()}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {ideaTemplates.map(template => (
                <button
                  className="flex items-center gap-1 rounded-full border border-(--ui-stroke-tertiary) px-2 py-0.5 text-[0.6875rem] text-(--ui-text-secondary) transition-colors hover:border-(--ui-stroke-secondary) hover:bg-(--ui-control-hover-background) hover:text-foreground disabled:opacity-50"
                  disabled={isSubmitting}
                  key={template.label}
                  onClick={() => setProjectIdea(template.idea)}
                  type="button"
                >
                  <span aria-hidden>{template.emoji}</span>
                  {template.label}
                </button>
              ))}
              <Tip label={projectTranslations.ideaShuffle}>
                <Button
                  aria-label={projectTranslations.ideaShuffle}
                  className="size-5 text-(--ui-text-quaternary) hover:text-foreground"
                  disabled={isSubmitting}
                  onClick={() => setIdeaTemplates(randomIdeaTemplates())}
                  size="icon-xs"
                  type="button"
                  variant="ghost"
                >
                  <Codicon name="refresh" size="0.75rem" />
                </Button>
              </Tip>
            </div>
          </div>
        )}

        {currentMode === 'add-folder' && (
          <Button disabled={isSubmitting} onClick={() => void handlePickDirectory()} type="button">
            <Codicon name="folder-opened" size="0.875rem" />
            {projectTranslations.addFolder}
          </Button>
        )}

        {currentMode !== 'add-folder' && (
          <DialogFooter>
            <Button disabled={isSubmitting} onClick={() => handleOpenChange(false)} type="button" variant="ghost">
              {t.common.cancel}
            </Button>
            <Button
              disabled={isSubmitting || !projectName.trim() || (currentMode === 'create' && projectFolders.length === 0)}
              onClick={() => void handlePrimarySubmit()}
              type="button"
            >
              {currentMode === 'rename' ? t.common.save : projectTranslations.create}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

import { useEffect, useMemo, useState, type ReactElement } from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useI18n } from '@/i18n'
import { readDesktopDir, setDesktopFsRemotePicker } from '@/lib/desktop-fs'
import { displayPath, pathLeaf } from '@/lib/display-path'
import { cn } from '@/lib/utils'

function sanitizeFolderPath(inputPath: string): string {
  return inputPath.replace(/\/+$/, '') || '/'
}

function resolveParentDirectory(inputPath: string): string {
  const sanitized = sanitizeFolderPath(inputPath)
  if (sanitized === '/') {
    return '/'
  }

  const parentSegment = sanitized.slice(0, sanitized.lastIndexOf('/'))
  return parentSegment || '/'
}

function resolvePathLeafName(inputPath: string): string {
  return pathLeaf(inputPath) || inputPath
}

interface PendingSelection {
  defaultPath: string
  resolve: (paths: string[]) => void
  title: string
}

export function RemoteFolderPicker(): ReactElement {
  const { t } = useI18n()
  const sidebarTranslations = t.rightSidebar
  const [activePendingSelection, setActivePendingSelection] = useState<PendingSelection | null>(null)
  const [currentDirectory, setCurrentDirectory] = useState('/')
  const [folderEntries, setFolderEntries] = useState<Array<{ name: string; path: string }>>([])
  const [directoryError, setDirectoryError] = useState<string | null>(null)
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(false)

  useEffect(() => {
    setDesktopFsRemotePicker({
      selectPaths: pickerOptions =>
        new Promise(resolve => {
          const startingPath = sanitizeFolderPath(pickerOptions?.defaultPath || '/')
          setCurrentDirectory(startingPath)
          setActivePendingSelection({
            defaultPath: startingPath,
            resolve,
            title: pickerOptions?.title || sidebarTranslations.remotePickerTitle
          })
        })
    })

    return () => setDesktopFsRemotePicker(null)
  }, [sidebarTranslations.remotePickerTitle])

  useEffect(() => {
    if (!activePendingSelection) {
      return
    }

    let isOperationActive = true
    setIsLoadingDirectory(true)
    setDirectoryError(null)

    void readDesktopDir(currentDirectory)
      .then(readResult => {
        if (!isOperationActive) {
          return
        }

        if (readResult.error) {
          setDirectoryError(readResult.error)
          setFolderEntries([])
          return
        }

        setFolderEntries(
          readResult.entries
            .filter(entry => entry.isDirectory)
            .map(entry => ({ name: entry.name, path: entry.path }))
        )
      })
      .catch(err => {
        if (isOperationActive) {
          setDirectoryError(err instanceof Error ? err.message : String(err))
          setFolderEntries([])
        }
      })
      .finally(() => {
        if (isOperationActive) {
          setIsLoadingDirectory(false)
        }
      })

    return () => {
      isOperationActive = false
    }
  }, [currentDirectory, activePendingSelection])

  const navigationBreadcrumbs = useMemo(() => {
    const rawSegments = sanitizeFolderPath(currentDirectory).split('/').filter(Boolean)
    const breadcrumbList = [{ label: '/', path: '/' }]
    let accumulatedPath = ''

    for (const segment of rawSegments) {
      accumulatedPath += `/${segment}`
      breadcrumbList.push({ label: segment, path: accumulatedPath })
    }

    return breadcrumbList
  }, [currentDirectory])

  const handleCloseDialog = (resolvedPaths: string[] = []) => {
    activePendingSelection?.resolve(resolvedPaths)
    setActivePendingSelection(null)
    setFolderEntries([])
    setDirectoryError(null)
  }

  return (
    <Dialog onOpenChange={isOpen => !isOpen && handleCloseDialog()} open={Boolean(activePendingSelection)}>
      <DialogContent
        bodyClassName="flex min-h-0 flex-col gap-0 overflow-hidden p-0"
        className="h-[min(36rem,calc(100vh-4rem))] max-w-lg"
      >
        <div className="shrink-0 border-b border-border/70 px-4 py-3">
          <DialogTitle className="text-sm">
            {activePendingSelection?.title || sidebarTranslations.remotePickerTitle}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs">
            {sidebarTranslations.remotePickerDescription}
          </DialogDescription>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 flex flex-wrap items-center gap-1 border-b border-border/50 px-3 py-2 text-xs text-muted-foreground">
            {navigationBreadcrumbs.map((crumb, crumbIndex) => (
              <button
                className={cn(
                  'rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground',
                  crumbIndex === navigationBreadcrumbs.length - 1 && 'text-foreground'
                )}
                key={crumb.path}
                onClick={() => setCurrentDirectory(crumb.path)}
                type="button"
              >
                {crumb.label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <FolderRow
              disabled={currentDirectory === '/'}
              name=".."
              onClick={() => setCurrentDirectory(resolveParentDirectory(currentDirectory))}
            />
            {isLoadingDirectory ? (
              <div className="flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground">
                <Codicon name="loading" size="0.8rem" spinning />
                {sidebarTranslations.loadingFiles}
              </div>
            ) : directoryError ? (
              <div className="px-2 py-3 text-xs text-destructive">
                {sidebarTranslations.unreadableBody(directoryError)}
              </div>
            ) : folderEntries.length === 0 ? (
              <div className="px-2 py-3 text-xs text-muted-foreground">
                {sidebarTranslations.emptyBody}
              </div>
            ) : (
              folderEntries.map(entry => (
                <FolderRow
                  key={entry.path}
                  name={resolvePathLeafName(entry.path)}
                  onClick={() => setCurrentDirectory(entry.path)}
                />
              ))
            )}
          </div>
        </div>

        <div className="shrink-0 flex items-center justify-between gap-2 border-t border-border/70 px-4 py-3">
          <div className="min-w-0 truncate text-xs text-muted-foreground">
            {displayPath(currentDirectory)}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button onClick={() => handleCloseDialog()} size="sm" variant="ghost">
              {t.common.cancel}
            </Button>
            <Button onClick={() => handleCloseDialog([currentDirectory])} size="sm">
              {sidebarTranslations.remotePickerSelect}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function FolderRow({
  disabled = false,
  name,
  onClick
}: {
  disabled?: boolean
  name: string
  onClick: () => void
}): ReactElement {
  return (
    <button
      className="row-hover flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-(--ui-text-secondary) hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <Codicon name="folder" size="0.875rem" />
      <span className="min-w-0 truncate">{name}</span>
    </button>
  )
}

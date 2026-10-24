import { useStore } from '@nanostores/react'
import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode } from 'react'

import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { translateNow, useI18n } from '@/i18n'
import { isDesktopFsRemoteMode } from '@/lib/desktop-fs'
import { isSubmitEnter } from '@/lib/ime'
import { IS_MAC } from '@/lib/keybinds/combo'
import { cn } from '@/lib/utils'
import {
  $fileActionDialog,
  beginInlineRename,
  cancelInlineRename,
  closeFileActionDialog,
  copyFilePath,
  downloadRemoteFile,
  executeFileDelete,
  executeFileRename,
  type FileActionTarget,
  requestFileDelete,
  revealFile,
  shouldOfferRemoteFileDownload,
  toRelativePath
} from '@/store/file-actions'
import { notifyError } from '@/store/notifications'

const IS_WIN = typeof navigator !== 'undefined' && /win/i.test(navigator.platform || navigator.userAgent || '')

export function isRenameShortcut(event: KeyboardEvent | ReactKeyboardEvent): boolean {
  return event.key === 'F2' || event.key === 'Enter'
}

export function pickRevealLabel(finderLabel: string, explorerLabel: string, fileManagerLabel: string): string {
  return IS_MAC ? finderLabel : IS_WIN ? explorerLabel : fileManagerLabel
}

interface FileEntryContextMenuProps {
  children: ReactNode
  isDirectory: boolean
  name: string
  path: string
  relativeTo?: null | string
}

export function FileEntryContextMenu({
  children,
  isDirectory,
  name,
  path,
  relativeTo
}: FileEntryContextMenuProps): ReactElement {
  const { t } = useI18n()
  const menuTranslations = t.fileMenu
  const isLocalFilesystem = !isDesktopFsRemoteMode()
  const canOfferRemoteDownload = shouldOfferRemoteFileDownload(isDirectory)
  const targetDescriptor: FileActionTarget = { isDirectory, name, path }
  const revealCommandLabel = pickRevealLabel(
    menuTranslations.revealFinder,
    menuTranslations.revealExplorer,
    menuTranslations.revealFileManager
  )

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={event => event.preventDefault()}>
        {isLocalFilesystem && (
          <>
            <ContextMenuItem onSelect={() => void revealFile(path)}>{revealCommandLabel}</ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem onSelect={() => void copyFilePath(path)}>{menuTranslations.copyPath}</ContextMenuItem>
        {relativeTo && (
          <ContextMenuItem onSelect={() => void copyFilePath(toRelativePath(path, relativeTo))}>
            {menuTranslations.copyRelativePath}
          </ContextMenuItem>
        )}
        {canOfferRemoteDownload && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => void downloadRemoteFile(path)}>{menuTranslations.download}</ContextMenuItem>
          </>
        )}
        {isLocalFilesystem && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => beginInlineRename(path)}>{menuTranslations.rename}</ContextMenuItem>
            <ContextMenuItem onSelect={() => requestFileDelete(targetDescriptor)} variant="destructive">
              {menuTranslations.delete}
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function FileActionDialogs(): ReactElement {
  const { t } = useI18n()
  const activeDialog = useStore($fileActionDialog)
  const isDeletionActive = activeDialog?.kind === 'delete'

  return (
    <ConfirmDialog
      confirmLabel={t.fileMenu.delete}
      description={t.fileMenu.deleteBody}
      destructive
      onClose={closeFileActionDialog}
      onConfirm={() => {
        if (isDeletionActive) {
          return executeFileDelete(activeDialog.path)
        }
      }}
      open={isDeletionActive}
      title={isDeletionActive ? t.fileMenu.deleteTitle(activeDialog.name) : ''}
    />
  )
}

interface InlineRenameInputProps {
  className?: string
  name: string
  path: string
}

export function InlineRenameInput({ className, name, path }: InlineRenameInputProps): ReactElement {
  const [currentValue, setCurrentValue] = useState(name)
  const isCommittedRef = useRef(false)
  const componentMountTimestamp = useRef(Date.now())

  const handleFinishRename = async (shouldCommit: boolean) => {
    if (isCommittedRef.current) {
      return
    }

    isCommittedRef.current = true
    const sanitizedName = currentValue.trim()

    if (shouldCommit && sanitizedName && sanitizedName !== name) {
      try {
        await executeFileRename(path, sanitizedName)
      } catch (err) {
        notifyError(err, translateNow('errors.genericFailure'))
      }
    }

    cancelInlineRename()
  }

  return (
    <input
      aria-label={translateNow('fileMenu.renameLabel')}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      autoFocus
      className={cn(
        'min-w-0 flex-1 rounded-sm border border-[color-mix(in_srgb,var(--dt-composer-ring)_55%,transparent)] bg-(--ui-bg-elevated) px-1 py-0 text-xs text-foreground outline-none',
        className
      )}
      onBlur={event => {
        if (Date.now() - componentMountTimestamp.current < 250) {
          event.currentTarget.focus()
          return
        }
        void handleFinishRename(true)
      }}
      onChange={event => setCurrentValue(event.target.value)}
      onClick={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onFocus={event => {
        const extensionIndex = event.currentTarget.value.lastIndexOf('.')
        event.currentTarget.setSelectionRange(
          0,
          extensionIndex > 0 ? extensionIndex : event.currentTarget.value.length
        )
      }}
      onKeyDown={event => {
        event.stopPropagation()
        if (isSubmitEnter(event)) {
          event.preventDefault()
          void handleFinishRename(true)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          void handleFinishRename(false)
        }
      }}
      spellCheck={false}
      value={currentValue}
    />
  )
}

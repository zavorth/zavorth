import { atom } from 'nanostores'
import { translateNow } from '@/i18n'
import {
  copyTextToClipboard,
  isDesktopFsRemoteMode,
  renameDesktopPath,
  revealDesktopPath,
  trashDesktopPath
} from '@/lib/desktop-fs'
import { downloadGatewayMediaFile } from '@/lib/media'
import { notify, notifyError } from '@/store/notifications'
import { notifyWorkspaceChanged } from '@/store/workspace-events'

export interface FileActionTarget {
  isDirectory: boolean
  name: string
  path: string
}

export type FileActionDialog = { kind: 'delete' } & FileActionTarget

export const $fileActionDialog = atom<FileActionDialog | null>(null)

export function requestFileDelete(target: FileActionTarget): void {
  $fileActionDialog.set({ kind: 'delete', ...target })
}

export function closeFileActionDialog(): void {
  $fileActionDialog.set(null)
}

export const $renamingPath = atom<null | string>(null)

export function beginInlineRename(path: string): void {
  $renamingPath.set(path)
}

export function cancelInlineRename(): void {
  $renamingPath.set(null)
}

export async function revealFile(targetPath: string): Promise<void> {
  try {
    await revealDesktopPath(targetPath)
  } catch (error) {
    notifyError(error, translateNow('errors.genericFailure'))
  }
}

export async function copyFilePath(targetPath: string): Promise<void> {
  try {
    await copyTextToClipboard(targetPath)
    notify({ durationMs: 1500, kind: 'info', message: translateNow('fileMenu.pathCopied') })
  } catch (error) {
    notifyError(error, translateNow('common.copyFailed'))
  }
}

export function shouldOfferRemoteFileDownload(
  isDirectory: boolean,
  isRemote = isDesktopFsRemoteMode()
): boolean {
  return isRemote && !isDirectory
}

export async function downloadRemoteFile(filePath: string): Promise<void> {
  try {
    const downloadStatus = await downloadGatewayMediaFile(filePath)

    if (downloadStatus.canceled || !downloadStatus.saved) {
      return
    }

    notify({ durationMs: 1500, kind: 'info', message: translateNow('fileMenu.downloadSaved') })
  } catch (error) {
    notifyError(error, translateNow('fileMenu.downloadFailed'))
  }
}

export function toRelativePath(absolutePath: string, rootPrefix: string): string {
  const normalizedRoot = rootPrefix.replace(/[\\/]+$/, '')

  if (absolutePath === normalizedRoot) {
    return absolutePath
  }

  if (absolutePath.startsWith(`${normalizedRoot}/`) || absolutePath.startsWith(`${normalizedRoot}\\`)) {
    return absolutePath.slice(normalizedRoot.length + 1)
  }

  return absolutePath
}

export async function executeFileRename(sourcePath: string, updatedName: string): Promise<void> {
  await renameDesktopPath(sourcePath, updatedName)
  notifyWorkspaceChanged()
}

export async function executeFileDelete(targetPath: string): Promise<void> {
  await trashDesktopPath(targetPath)
  notifyWorkspaceChanged()
}

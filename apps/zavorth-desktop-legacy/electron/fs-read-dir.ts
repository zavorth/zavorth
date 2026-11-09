import fs from 'node:fs'
import path from 'node:path'
import { resolveDirectoryForIpc } from './hardening'
import { resolveLocalReadPath } from './wsl-path-bridge'

const MAXIMUM_CONCURRENT_STAT_OPERATIONS = 16

const IGNORED_DIRECTORY_NAMES = new Set<string>([
  '.git',
  '.hg',
  '.svn',
  '.cache',
  '.next',
  '.turbo',
  '.venv',
  '__pycache__',
  'build',
  'dist',
  'node_modules',
  'target',
  'venv'
])

export interface DirectoryEntryItem {
  readonly name: string
  readonly path: string
  readonly isDirectory: boolean
}

export interface ReadDirResult {
  readonly entries: DirectoryEntryItem[]
  readonly error?: string
}

export interface ReadDirOptions {
  readonly fs?: any
}

export class DirectoryTreeInspector {
  private static isDirentDirectory(dirent: any): boolean {
    return typeof dirent?.isDirectory === 'function' && dirent.isDirectory()
  }

  private static isDirentFile(dirent: any): boolean {
    return typeof dirent?.isFile === 'function' && dirent.isFile()
  }

  private static isDirentSymlink(dirent: any): boolean {
    return typeof dirent?.isSymbolicLink === 'function' && dirent.isSymbolicLink()
  }

  private static async inspectEntry(
    dirent: any,
    baseDirectory: string,
    fileSystem: any
  ): Promise<DirectoryEntryItem> {
    const targetPath = path.join(baseDirectory, dirent.name)
    let isDirectory = this.isDirentDirectory(dirent)

    if (!isDirectory && (this.isDirentSymlink(dirent) || !this.isDirentFile(dirent))) {
      try {
        const stats = await fileSystem.promises.stat(targetPath)
        isDirectory = stats.isDirectory()
      } catch {
        isDirectory = false
      }
    }

    return {
      name: dirent.name,
      path: targetPath,
      isDirectory
    }
  }

  private static async executeWithConcurrencyPool<T, R>(
    items: readonly T[],
    concurrencyLimit: number,
    transformer: (item: T) => Promise<R>
  ): Promise<R[]> {
    const results: R[] = new Array(items.length)
    let cursor = 0

    const executeWorker = async (): Promise<void> => {
      while (cursor < items.length) {
        const currentIndex = cursor
        cursor += 1
        results[currentIndex] = await transformer(items[currentIndex]!)
      }
    }

    const workerPool = Array.from(
      { length: Math.min(concurrencyLimit, items.length) },
      () => executeWorker()
    )

    await Promise.all(workerPool)
    return results
  }

  public static async inspectDirectory(
    rawPath: string | null | undefined,
    options: ReadDirOptions = {}
  ): Promise<ReadDirResult> {
    const fileSystem = options.fs || fs
    const resolvedInputPath = resolveLocalReadPath(String(rawPath ?? ''))

    let verifiedDirectory: string
    try {
      const securityCheck = await resolveDirectoryForIpc(resolvedInputPath, {
        fs: fileSystem,
        purpose: 'Directory read'
      })
      verifiedDirectory = securityCheck.resolvedPath
    } catch (err: unknown) {
      const errorCode = (err as { code?: string })?.code || 'read-error'
      return { entries: [], error: errorCode }
    }

    try {
      const rawDirents = await fileSystem.promises.readdir(verifiedDirectory, { withFileTypes: true })
      const filteredDirents = rawDirents.filter((entry: any) => !IGNORED_DIRECTORY_NAMES.has(entry.name))

      const inspectedEntries = await this.executeWithConcurrencyPool(
        filteredDirents,
        MAXIMUM_CONCURRENT_STAT_OPERATIONS,
        (dirent: any) => this.inspectEntry(dirent, verifiedDirectory, fileSystem)
      )

      inspectedEntries.sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) {
          return a.isDirectory ? -1 : 1
        }
        return a.name.localeCompare(b.name)
      })

      return { entries: inspectedEntries }
    } catch (err: unknown) {
      const errorCode = (err as { code?: string })?.code || 'read-error'
      return { entries: [], error: errorCode }
    }
  }
}

export async function readDirForIpc(
  dirPath: string | null | undefined,
  options: ReadDirOptions = {}
): Promise<ReadDirResult> {
  return DirectoryTreeInspector.inspectDirectory(dirPath, options)
}

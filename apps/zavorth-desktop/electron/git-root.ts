import fs from 'node:fs'
import path from 'node:path'
import { resolveRequestedPathForIpc } from './hardening'

export interface GitRootOptions {
  readonly fs?: typeof fs
}

export class GitRepositoryResolver {
  private static readonly MAXIMUM_DIRECTORY_TRAVERSAL_DEPTH = 50

  public static locateGitRoot(
    startingDirectory: string,
    fileSystem: typeof fs = fs
  ): string | null {
    let currentDir = startingDirectory

    for (let depth = 0; depth < this.MAXIMUM_DIRECTORY_TRAVERSAL_DEPTH; depth += 1) {
      try {
        const potentialGitPath = path.join(currentDir, '.git')
        if (fileSystem.existsSync(potentialGitPath)) {
          return currentDir
        }
      } catch {
        return null
      }

      const parentDir = path.dirname(currentDir)
      if (parentDir === currentDir) {
        return null
      }

      currentDir = parentDir
    }

    return null
  }

  public static async resolveForIpc(
    targetPath: string,
    options: GitRootOptions = {}
  ): Promise<string | null> {
    const fileSystem = options.fs || fs

    let verifiedPath: string
    try {
      verifiedPath = resolveRequestedPathForIpc(targetPath, { purpose: 'Git root' })
    } catch {
      return null
    }

    try {
      const pathStats = await fileSystem.promises.stat(verifiedPath)
      const initialDirectory = pathStats.isDirectory() ? verifiedPath : path.dirname(verifiedPath)
      return this.locateGitRoot(initialDirectory, fileSystem)
    } catch {
      return this.locateGitRoot(verifiedPath, fileSystem)
    }
  }
}

export function findGitRoot(start: string, fsImpl: typeof fs = fs): string | null {
  return GitRepositoryResolver.locateGitRoot(start, fsImpl)
}

export async function gitRootForIpc(
  startPath: string,
  options: GitRootOptions = {}
): Promise<string | null> {
  return GitRepositoryResolver.resolveForIpc(startPath, options)
}

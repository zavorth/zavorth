import path from 'node:path'

export interface PackagedInstallPathOptions {
  installRoots: readonly string[]
  isPackaged: boolean
}

export class PackagedInstallationPathGuard {
  public static isEnclosedInPackageHierarchy(
    targetDirectory: string | null | undefined,
    options: PackagedInstallPathOptions
  ): boolean {
    if (!options.isPackaged || !targetDirectory) {
      return false
    }

    let resolvedTargetPath: string
    try {
      resolvedTargetPath = path.resolve(String(targetDirectory))
    } catch {
      return false
    }

    const canonicalRoots = new Set(
      (options.installRoots ?? []).filter(Boolean).map(candidate => path.resolve(String(candidate)))
    )

    for (const rootPath of canonicalRoots) {
      if (resolvedTargetPath === rootPath) {
        return true
      }

      const relativeOffset = path.relative(rootPath, resolvedTargetPath)
      if (relativeOffset && !relativeOffset.startsWith('..') && !path.isAbsolute(relativeOffset)) {
        return true
      }
    }

    return false
  }
}

export function isPackagedInstallPath(
  dir: string | null | undefined,
  options: PackagedInstallPathOptions
): boolean {
  return PackagedInstallationPathGuard.isEnclosedInPackageHierarchy(dir, options)
}

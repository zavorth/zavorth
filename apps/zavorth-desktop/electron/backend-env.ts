import path from 'node:path'

// Match the POSIX fallback surface used by the backend environment.
// macOS apps launched from Finder/Dock often inherit only /usr/bin:/bin:/usr/sbin:/sbin,
// which misses Apple Silicon Homebrew and user-installed CLI tools.
const POSIX_SANE_PATH_ENTRIES = Object.freeze([
  '/opt/homebrew/bin',
  '/opt/homebrew/sbin',
  '/usr/local/sbin',
  '/usr/local/bin',
  '/usr/sbin',
  '/usr/bin',
  '/sbin',
  '/bin'
])

function delimiterForPlatform(platform: string = process.platform): string {
  return platform === 'win32' ? ';' : ':'
}

function pathModuleForPlatform(platform: string = process.platform): typeof path.win32 | typeof path.posix {
  return platform === 'win32' ? path.win32 : path.posix
}

function pathEnvKey(env: Record<string, string | undefined> = process.env, platform: string = process.platform): string {
  if (platform !== 'win32') {
    return 'PATH'
  }

  return Object.keys(env || {}).find(key => key.toUpperCase() === 'PATH') || 'PATH'
}

function currentPathValue(env: Record<string, string | undefined> = process.env, platform: string = process.platform): string {
  const key = pathEnvKey(env, platform)

  return env?.[key] || ''
}

function appendUniquePathEntries(
  entries: (string | readonly string[] | (string | null | undefined)[] | null | undefined)[],
  { delimiter = path.delimiter }: { delimiter?: string } = {}
): string {
  const seen = new Set<string>()
  const ordered: string[] = []

  for (const entry of entries) {
    if (!entry) {
      continue
    }

    const parts = Array.isArray(entry) ? entry : String(entry).split(delimiter)

    for (const part of parts) {
      if (!part || seen.has(part)) {
        continue
      }

      seen.add(part)
      ordered.push(part)
    }
  }

  return ordered.join(delimiter)
}

interface PathOptions {
  platform?: string
  pathModule?: typeof path.win32 | typeof path.posix
}

/**
 * Zavorth-managed Node.js directories, in preferred lookup order.
 *
 * There are two on-disk layouts: Windows portable Node straight into `%LOCALAPPDATA%\zavorth\node`
 * and POSIX `$ZAVORTH_HOME/node/bin`. Emit BOTH on every platform so mixed and migrated
 * installs resolve cleanly.
 */
function zavorthManagedNodePathEntries(
  zavorthHome: string | null | undefined,
  { platform = process.platform, pathModule = pathModuleForPlatform(platform) }: PathOptions = {}
): string[] {
  if (!zavorthHome) {
    return []
  }

  const root = pathModule.join(zavorthHome, 'node')
  const bin = pathModule.join(root, 'bin')

  return platform === 'win32' ? [root, bin] : [bin, root]
}

export const zavorthManagedNodePathEntries = zavorthManagedNodePathEntries

interface DesktopBackendPathOptions extends PathOptions {
  zavorthHome?: string | null
  zavorthHome?: string | null
  venvRoot?: string | null
  currentPath?: string
}

function buildDesktopBackendPath({
  zavorthHome,
  zavorthHome = zavorthHome,
  venvRoot,
  currentPath = '',
  platform = process.platform,
  pathModule = pathModuleForPlatform(platform)
}: DesktopBackendPathOptions = {}): string {
  const delimiter = delimiterForPlatform(platform)
  const nodeDirs = zavorthManagedNodePathEntries(zavorthHome, { platform, pathModule })
  const venvBin = venvRoot ? pathModule.join(venvRoot, platform === 'win32' ? 'Scripts' : 'bin') : null
  const saneEntries = platform === 'win32' ? [] : POSIX_SANE_PATH_ENTRIES

  return appendUniquePathEntries([nodeDirs, venvBin, currentPath, saneEntries], { delimiter })
}

function normalizeZavorthHomeRoot(
  zavorthHome: string | null | undefined,
  { pathModule = pathModuleForPlatform(process.platform) }: PathOptions = {}
): string | null | undefined {
  if (!zavorthHome) {
    return zavorthHome
  }

  const resolved = pathModule.resolve(String(zavorthHome))
  const parent = pathModule.dirname(resolved)

  if (pathModule.basename(parent).toLowerCase() === 'profiles') {
    return pathModule.dirname(parent)
  }

  return resolved
}

export const normalizeHermesHomeRoot = normalizeZavorthHomeRoot

interface DesktopBackendEnvOptions extends PathOptions {
  zavorthHome?: string | null
  zavorthHome?: string | null
  pythonPathEntries?: string[]
  venvRoot?: string | null
  currentEnv?: Record<string, string | undefined>
}

function buildDesktopBackendEnv({
  zavorthHome,
  zavorthHome = zavorthHome,
  pythonPathEntries = [],
  venvRoot,
  currentEnv = process.env,
  platform = process.platform,
  pathModule = pathModuleForPlatform(platform)
}: DesktopBackendEnvOptions = {}): Record<string, string | undefined> {
  const delimiter = delimiterForPlatform(platform)
  const currentPythonPath = currentEnv?.PYTHONPATH || ''
  const key = pathEnvKey(currentEnv, platform)

  return {
    PYTHONPATH: appendUniquePathEntries([...pythonPathEntries, currentPythonPath], { delimiter }),
    PYTHONUTF8: currentEnv?.PYTHONUTF8 ?? '1',
    [key]: buildDesktopBackendPath({
      zavorthHome,
      venvRoot,
      currentPath: currentPathValue(currentEnv, platform),
      platform,
      pathModule
    })
  }
}

export {
  appendUniquePathEntries,
  buildDesktopBackendEnv,
  buildDesktopBackendPath,
  delimiterForPlatform,
  normalizeZavorthHomeRoot,
  pathEnvKey,
  POSIX_SANE_PATH_ENTRIES,
  zavorthManagedNodePathEntries
}

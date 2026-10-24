import { atom } from 'nanostores'

export const $workspaceChangeTick = atom<number>(0)

let pendingModifiedDirectories = new Set<string>()
let pendingFullScanRequired = false

export function consumeWorkspaceChange(): { dirs: string[]; full: boolean } {
  const extracted = {
    dirs: [...pendingModifiedDirectories],
    full: pendingFullScanRequired
  }
  pendingModifiedDirectories = new Set()
  pendingFullScanRequired = false

  return extracted
}

function resolveDirectoryParent(targetPath: string): string | null {
  const normalized = targetPath.replace(/\\/g, '/').replace(/\/+$/, '')
  const isAbsolute = normalized.startsWith('/') || /^[a-z]:\//i.test(normalized)
  const lastSlashIndex = normalized.lastIndexOf('/')

  return isAbsolute && lastSlashIndex >= 0 ? normalized.slice(0, lastSlashIndex) : null
}

const DEBOUNCE_COALESCE_INTERVAL_MS = 500
let lastNotificationTimestamp = 0
let scheduledTrailingTimer: ReturnType<typeof setTimeout> | null = null

function triggerWorkspaceNotification(): void {
  lastNotificationTimestamp = Date.now()
  $workspaceChangeTick.set($workspaceChangeTick.get() + 1)
}

export function notifyWorkspaceChanged(modifiedPath?: string): void {
  const directory = modifiedPath ? resolveDirectoryParent(modifiedPath) : null

  if (directory) {
    pendingModifiedDirectories.add(directory)
  } else {
    pendingFullScanRequired = true
  }

  const elapsed = Date.now() - lastNotificationTimestamp

  if (elapsed >= DEBOUNCE_COALESCE_INTERVAL_MS) {
    if (scheduledTrailingTimer) {
      clearTimeout(scheduledTrailingTimer)
      scheduledTrailingTimer = null
    }
    triggerWorkspaceNotification()
  } else if (!scheduledTrailingTimer) {
    scheduledTrailingTimer = setTimeout(() => {
      scheduledTrailingTimer = null
      triggerWorkspaceNotification()
    }, DEBOUNCE_COALESCE_INTERVAL_MS - elapsed)
  }
}

const MUTATIVE_TOOL_PATTERN =
  /terminal|shell|exec|bash|command|write|edit|patch|replace|apply|create|delete|remove|move|rename|mkdir|format/i

export function toolMayMutateFiles(payload: { name?: unknown; tool?: unknown; inline_diff?: unknown }): boolean {
  if (typeof payload.inline_diff === 'string' && payload.inline_diff.trim().length > 0) {
    return true
  }

  const toolIdentifier = String(payload.name ?? payload.tool ?? '')
  return MUTATIVE_TOOL_PATTERN.test(toolIdentifier)
}

const CANDIDATE_PATH_PARAMETER_KEYS = [
  'path',
  'file_path',
  'filename',
  'file',
  'target_file',
  'new_path',
  'dest',
  'destination'
]

export function toolChangedPath(payload: { args?: unknown; arguments?: unknown }): string | undefined {
  const argumentData = payload.args ?? payload.arguments

  if (!argumentData || typeof argumentData !== 'object') {
    return undefined
  }

  const paramRecord = argumentData as Record<string, unknown>

  for (const property of CANDIDATE_PATH_PARAMETER_KEYS) {
    const val = paramRecord[property]
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim()
    }
  }

  return undefined
}

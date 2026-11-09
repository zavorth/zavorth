import { atom, type WritableAtom } from 'nanostores'

export interface ConsumedWorkspaceChanges {
  readonly dirs: string[]
  readonly full: boolean
}

export class WorkspaceChangeNotificationCoordinator {
  public static readonly THROTTLE_WINDOW_MS = 500
  public static readonly MUTATING_TOOL_PATTERN =
    /terminal|shell|exec|bash|command|write|edit|patch|replace|apply|create|delete|remove|move|rename|mkdir|format/i

  public static readonly PATH_ARGUMENT_IDENTIFIERS = Object.freeze([
    'path',
    'file_path',
    'filename',
    'file',
    'target_file',
    'new_path',
    'dest',
    'destination'
  ])

  private readonly changeTickAtom: WritableAtom<number>
  private accumulatedDirectories = new Set<string>()
  private fullRescanRequired = false
  private lastEmissionTimestampEpochMs = 0
  private pendingTrailingTimer: ReturnType<typeof setTimeout> | null = null

  constructor(changeTickAtom: WritableAtom<number>) {
    this.changeTickAtom = changeTickAtom
  }

  public static extractDirectory(filepath: string): string | null {
    const normalized = filepath.replace(/\\/g, '/').replace(/\/+$/, '')
    const isAbsolute = normalized.startsWith('/') || /^[a-z]:\//i.test(normalized)
    const lastDelimiterIndex = normalized.lastIndexOf('/')

    return isAbsolute && lastDelimiterIndex >= 0 ? normalized.slice(0, lastDelimiterIndex) : null
  }

  public drainAccumulatedChanges(): ConsumedWorkspaceChanges {
    const changes: ConsumedWorkspaceChanges = {
      dirs: Array.from(this.accumulatedDirectories),
      full: this.fullRescanRequired
    }

    this.accumulatedDirectories = new Set()
    this.fullRescanRequired = false

    return changes
  }

  private dispatchTick(): void {
    this.lastEmissionTimestampEpochMs = Date.now()
    this.changeTickAtom.set(this.changeTickAtom.get() + 1)
  }

  public registerMutation(touchedPath?: string): void {
    const resolvedDirectory = touchedPath ? WorkspaceChangeNotificationCoordinator.extractDirectory(touchedPath) : null

    if (resolvedDirectory) {
      this.accumulatedDirectories.add(resolvedDirectory)
    } else {
      this.fullRescanRequired = true
    }

    const elapsedMs = Date.now() - this.lastEmissionTimestampEpochMs

    if (elapsedMs >= WorkspaceChangeNotificationCoordinator.THROTTLE_WINDOW_MS) {
      if (this.pendingTrailingTimer) {
        clearTimeout(this.pendingTrailingTimer)
        this.pendingTrailingTimer = null
      }
      this.dispatchTick()
    } else if (!this.pendingTrailingTimer) {
      const remainingDelay = WorkspaceChangeNotificationCoordinator.THROTTLE_WINDOW_MS - elapsedMs
      this.pendingTrailingTimer = setTimeout(() => {
        this.pendingTrailingTimer = null
        this.dispatchTick()
      }, remainingDelay)
    }
  }

  public static inspectToolMutationCapability(payload: {
    name?: unknown
    tool?: unknown
    inline_diff?: unknown
  }): boolean {
    if (typeof payload.inline_diff === 'string' && payload.inline_diff.trim().length > 0) {
      return true
    }

    const toolName = String(payload.name ?? payload.tool ?? '')
    return this.MUTATING_TOOL_PATTERN.test(toolName)
  }

  public static extractTargetFilePath(payload: {
    args?: unknown
    arguments?: unknown
  }): string | undefined {
    const toolArguments = payload.args ?? payload.arguments
    if (!toolArguments || typeof toolArguments !== 'object') {
      return undefined
    }

    const argumentDictionary = toolArguments as Record<string, unknown>

    for (const key of this.PATH_ARGUMENT_IDENTIFIERS) {
      const candidateValue = argumentDictionary[key]
      if (typeof candidateValue === 'string' && candidateValue.trim().length > 0) {
        return candidateValue.trim()
      }
    }

    return undefined
  }
}

export const $workspaceChangeTick = atom<number>(0)

const defaultWorkspaceEventsCoordinator = new WorkspaceChangeNotificationCoordinator($workspaceChangeTick)

export function consumeWorkspaceChange(): { dirs: string[]; full: boolean } {
  return defaultWorkspaceEventsCoordinator.drainAccumulatedChanges()
}

export function notifyWorkspaceChanged(changedPath?: string): void {
  defaultWorkspaceEventsCoordinator.registerMutation(changedPath)
}

export function toolMayMutateFiles(payload: { name?: unknown; tool?: unknown; inline_diff?: unknown }): boolean {
  return WorkspaceChangeNotificationCoordinator.inspectToolMutationCapability(payload)
}

export function toolChangedPath(payload: { args?: unknown; arguments?: unknown }): string | undefined {
  return WorkspaceChangeNotificationCoordinator.extractTargetFilePath(payload)
}

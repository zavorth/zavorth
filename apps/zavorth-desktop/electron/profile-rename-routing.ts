import { profileNameFromPath } from './profile-delete-routing'

export interface ProfileRenameRequest {
  readonly body?: unknown
  readonly method?: unknown
  readonly path?: unknown
}

export interface ProfileRename {
  readonly newName: string
  readonly oldName: string
}

export interface ProfileRenameLifecycleDeps {
  readonly isValidProfileName: (profile: string) => boolean
  readonly primaryProfileKey: () => string
  readonly reloadPrimaryWindow: () => void
  readonly restartPrimaryBackend: () => Promise<void>
  readonly teardownPoolBackendAndWait: (profile: string) => Promise<void>
  readonly teardownPrimaryBackendAndWait: () => Promise<void>
  readonly writeActiveDesktopProfile: (profile: string) => void
}

export interface ProfileRenameLifecycle {
  readonly complete: () => Promise<void>
  readonly kind: 'pool' | 'primary'
  readonly rename: ProfileRename
  readonly rollback: () => Promise<void>
  readonly routeProfile: null
}

export class ProfileRenameCoordinator {
  public static parseRequestBody(rawBody: unknown): Record<string, unknown> {
    if (rawBody == null || rawBody === '') {
      return {}
    }

    if (typeof rawBody === 'object' && !Array.isArray(rawBody)) {
      return rawBody as Record<string, unknown>
    }

    try {
      const parsed = JSON.parse(String(rawBody))
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }

  public static extractRenameSpecification(
    request: ProfileRenameRequest | null | undefined
  ): ProfileRename | null {
    if (!request) return null

    const methodUpper = String(request.method || 'GET').toUpperCase()
    if (methodUpper !== 'PATCH') return null

    const extractedOldName = profileNameFromPath(request.path)
    if (!extractedOldName || extractedOldName === 'default') {
      return null
    }

    const parsedJson = this.parseRequestBody(request.body)
    const normalizedNewName = String(parsedJson.new_name || '')
      .trim()
      .toLowerCase()

    if (!normalizedNewName || normalizedNewName === 'default') {
      return null
    }

    return {
      oldName: extractedOldName,
      newName: normalizedNewName
    }
  }

  public static async prepareLifecycle(
    request: ProfileRenameRequest | null | undefined,
    deps: ProfileRenameLifecycleDeps
  ): Promise<ProfileRenameLifecycle | null> {
    const renameSpec = this.extractRenameSpecification(request)

    if (
      !renameSpec ||
      !deps.isValidProfileName(renameSpec.oldName) ||
      !deps.isValidProfileName(renameSpec.newName)
    ) {
      return null
    }

    const currentPrimary = deps.primaryProfileKey()

    if (renameSpec.oldName !== currentPrimary) {
      await deps.teardownPoolBackendAndWait(renameSpec.oldName)

      return {
        complete: async () => {},
        kind: 'pool',
        rename: renameSpec,
        rollback: async () => {},
        routeProfile: null
      }
    }

    deps.writeActiveDesktopProfile('default')

    try {
      await deps.teardownPrimaryBackendAndWait()
    } catch (teardownErr) {
      deps.writeActiveDesktopProfile(renameSpec.oldName)
      try {
        await deps.restartPrimaryBackend()
      } catch {
        // Retain original teardown failure
      }
      throw teardownErr
    }

    return {
      complete: async () => {
        deps.writeActiveDesktopProfile(renameSpec.newName)
        try {
          await deps.teardownPrimaryBackendAndWait()
        } finally {
          deps.reloadPrimaryWindow()
        }
      },
      kind: 'primary',
      rename: renameSpec,
      rollback: async () => {
        deps.writeActiveDesktopProfile(renameSpec.oldName)
        try {
          await deps.teardownPrimaryBackendAndWait()
        } finally {
          await deps.restartPrimaryBackend()
        }
      },
      routeProfile: null
    }
  }
}

export function profileRenameFromRequest(
  request: ProfileRenameRequest | null | undefined
): ProfileRename | null {
  return ProfileRenameCoordinator.extractRenameSpecification(request)
}

export async function prepareProfileRenameLifecycle(
  request: ProfileRenameRequest | null | undefined,
  deps: ProfileRenameLifecycleDeps
): Promise<ProfileRenameLifecycle | null> {
  return ProfileRenameCoordinator.prepareLifecycle(request, deps)
}

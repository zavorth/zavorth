import type { ArtifactRecord } from '@/store/artifacts'
import type { SessionInfo } from '@/types/zavorth'

export interface StudioWorkspaceGroup {
  id: string
  name: string
  sessionIds: string[]
}

export interface StudioSpaceSummary {
  readonly id: string
  readonly isDefault: boolean
}

export function selectStudioSpaceId(
  spaces: readonly StudioSpaceSummary[],
  currentSpaceId: string | null
): string | null {
  if (currentSpaceId && spaces.some(space => space.id === currentSpaceId)) {
    return currentSpaceId
  }

  return spaces.find(space => space.isDefault)?.id ?? spaces[0]?.id ?? null
}

export function filterDesignsBySpace<T extends { readonly spaceId: string }>(
  designs: readonly T[],
  spaceId: string | null
): T[] {
  if (!spaceId) {
    return []
  }

  return designs.filter(design => design.spaceId === spaceId)
}

export function matchesStudioSearch(item: ArtifactRecord, query: string): boolean {
  if (!query) {
    return true
  }

  return [item.title, item.kind, item.language].some(value => value.toLocaleLowerCase().includes(query))
}

export function groupSessionsByWorkspace(sessions: readonly SessionInfo[]): StudioWorkspaceGroup[] {
  const groups = new Map<string, StudioWorkspaceGroup>()

  for (const session of sessions) {
    const root = session.git_repo_root?.trim() || session.cwd?.trim()

    if (!root) {
      continue
    }

    const id = normalizeWorkspacePath(root)
    const group = groups.get(id) ?? { id, name: root.split(/[\\/]/).filter(Boolean).at(-1) || root, sessionIds: [] }
    group.sessionIds.push(session.id)
    groups.set(id, group)
  }

  return [...groups.values()].sort((left, right) => left.name.localeCompare(right.name))
}

export function resolveStoredStudioSessionId(
  sessions: readonly SessionInfo[],
  candidateIds: readonly (string | null)[]
): string | null {
  for (const candidateId of candidateIds) {
    if (!candidateId) {
      continue
    }

    const session = sessions.find(
      row => row.id === candidateId || row._lineage_root_id === candidateId || row._lineage_ids?.includes(candidateId)
    )

    if (session) {
      return session.id
    }
  }

  return null
}

export function pathsMatch(workspaceId: string, path: string | null | undefined): boolean {
  return Boolean(path && workspaceId === normalizeWorkspacePath(path))
}

function normalizeWorkspacePath(path: string): string {
  const normalized = path.trim().replace(/[\\/]+/g, '/')
  const isWindowsPath = /^[a-z]:\//i.test(normalized) || normalized.startsWith('//')
  const trimmed = normalized.replace(/\/+$/, '')

  if (isWindowsPath) {
    const driveRoot = /^([a-z]:)$/i.exec(trimmed)
    return driveRoot ? `${driveRoot[1]?.toLowerCase()}/` : trimmed.toLowerCase()
  }

  return trimmed || '/'
}

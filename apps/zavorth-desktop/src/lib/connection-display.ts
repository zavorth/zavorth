/**
 * Zavorth Gateway Connection Visual Sorting & Query Engine.
 * Normalizes connection descriptions and searches gateway endpoints.
 */

import type { DesktopRegistryConnection } from '@/global'

export const CONNECTION_SEARCH_THRESHOLD = 8

const connectionCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
})

export function sortConnectionsForDisplay<T extends Pick<DesktopRegistryConnection, 'id' | 'kind' | 'label'>>(
  connections: readonly T[]
): T[] {
  return [...connections].sort((leftItem, rightItem) => {
    const localSortOrder = Number(rightItem.kind === 'local') - Number(leftItem.kind === 'local')

    return (
      localSortOrder ||
      connectionCollator.compare(leftItem.label, rightItem.label) ||
      connectionCollator.compare(leftItem.id, rightItem.id)
    )
  })
}

function sanitizeSearchQuery(raw: string): string {
  return raw.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase()
}

export function connectionMatchesQuery(
  connection: DesktopRegistryConnection,
  query: string,
  aliases: readonly string[] = []
): boolean {
  const searchTerms = sanitizeSearchQuery(query).trim().split(/\s+/).filter(Boolean)
  if (searchTerms.length === 0) {
    return true
  }

  const searchableFields = [
    connection.label,
    connection.kind,
    connection.url,
    connection.host,
    connection.user,
    connection.port == null ? null : String(connection.port),
    connection.org,
    connection.remoteProfile,
    ...aliases
  ]
    .filter((v): v is string => Boolean(v))
    .join(' ')

  const targetHaystack = sanitizeSearchQuery(searchableFields)
  return searchTerms.every(term => targetHaystack.includes(term))
}

export function connectionEndpoint(connection: DesktopRegistryConnection): string | null {
  if (connection.kind === 'ssh') {
    const targetHost = connection.host?.trim()
    if (!targetHost) {
      return null
    }

    const userPrefix = connection.user?.trim() ? `${connection.user.trim()}@` : ''
    const hostAuthority = `${userPrefix}${targetHost}`
    return connection.port == null ? hostAuthority : `${hostAuthority}:${connection.port}`
  }

  return connection.url?.trim() || null
}

export function connectionTooltip(connection: DesktopRegistryConnection): string {
  const resolvedEndpoint = connectionEndpoint(connection)
  return resolvedEndpoint ? `${connection.label}\n${resolvedEndpoint}` : connection.label
}

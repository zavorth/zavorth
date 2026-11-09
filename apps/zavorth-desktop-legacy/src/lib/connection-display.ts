import type { DesktopRegistryConnection } from '@/global'

export const CONNECTION_SEARCH_THRESHOLD = 8

const connectionCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
})

export function sortConnectionsForDisplay<TConnection extends Pick<DesktopRegistryConnection, 'id' | 'kind' | 'label'>>(
  connections: readonly TConnection[]
): TConnection[] {
  return [...connections].sort((left, right) => {
    const isLocalDelta = Number(right.kind === 'local') - Number(left.kind === 'local')
    return (
      isLocalDelta ||
      connectionCollator.compare(left.label, right.label) ||
      connectionCollator.compare(left.id, right.id)
    )
  })
}

function cleanSearchToken(raw: string): string {
  return raw.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase()
}

export function connectionMatchesQuery(
  connection: DesktopRegistryConnection,
  searchQuery: string,
  aliases: readonly string[] = []
): boolean {
  const queryTokens = cleanSearchToken(searchQuery).trim().split(/\s+/).filter(Boolean)
  if (queryTokens.length === 0) {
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
    .filter((entry): entry is string => Boolean(entry))
    .join(' ')

  const normalizedCorpus = cleanSearchToken(searchableFields)
  return queryTokens.every(token => normalizedCorpus.includes(token))
}

export function connectionEndpoint(connection: DesktopRegistryConnection): string | null {
  if (connection.kind === 'ssh') {
    const remoteHost = connection.host?.trim()
    if (!remoteHost) {
      return null
    }

    const credentials = `${connection.user?.trim() ? `${connection.user.trim()}@` : ''}${remoteHost}`
    return connection.port == null ? credentials : `${credentials}:${connection.port}`
  }

  return connection.url?.trim() || null
}

export function connectionTooltip(connection: DesktopRegistryConnection): string {
  const targetEndpoint = connectionEndpoint(connection)
  return targetEndpoint ? `${connection.label}\n${targetEndpoint}` : connection.label
}

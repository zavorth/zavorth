import { SKILLS_ROUTE } from '../routes'

const CAPABILITY_TAB_ROUTING: Readonly<Record<string, string>> = {
  mcp: 'server',
  plugins: 'plugin',
}

/**
 * Maps legacy settings tab links to their modern Capabilities destination route.
 * Returns null if the specified query does not match a migrated tab.
 */
export function movedSettingsTabRedirect(queryString: string): string | null {
  const queryParams = new URLSearchParams(queryString)
  const tabName = queryParams.get('tab')
  const rowQueryKey = tabName ? CAPABILITY_TAB_ROUTING[tabName] : undefined

  if (!tabName || rowQueryKey === undefined) {
    return null
  }

  const selectedRow = queryParams.get(rowQueryKey)
  const rowParamSuffix = selectedRow ? `&${rowQueryKey}=${encodeURIComponent(selectedRow)}` : ''

  return `${SKILLS_ROUTE}?tab=${tabName}${rowParamSuffix}`
}

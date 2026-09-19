/**
 * Shared resolver for in-app navigation targets that must stay compatible with
 * `zavorth://` deep links and `host.navigate('/path?…')`.
 *
 * Notification activation, deep-link delivery, and plugin `activate` payloads
 * all funnel through here so a toast click and an OS deep link land on the
 * same hash-router path.
 *
 * Supported deep-link shapes:
 *  - `zavorth://index-network/intent/1` → `/index-network/intent/1` (plugin-scoped)
 *  - `zavorth://open/my-page?item=x` → `/my-page?item=x` (generic open)
 *  - `/my-page?item=x` / `#/my-page?item=x` (hash-router paths)
 */

export type ZavorthOpenTarget = string | { href: string } | { path: string; params?: Record<string, string> }
export type HermesOpenTarget = ZavorthOpenTarget

const ZAVORTH_PROTOCOL = 'zavorth:'

/** Hostnames owned by core deep-link handlers — never treated as plugin routes. */
const RESERVED_DEEP_LINK_KINDS = new Set([
  'blueprint',
  'chat',
  'install',
  'mcp',
  'open',
  'plugin',
  'plugin-agent',
  'plugin-desktop',
  'settings',
  'skill'
])

function appendSearch(path: string, params: URLSearchParams | Record<string, string> | undefined): string {
  if (!params) {
    return path
  }

  const search =
    params instanceof URLSearchParams
      ? params
      : new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''))

  const qs = search.toString()

  if (!qs) {
    return path
  }

  return path.includes('?') ? `${path}&${qs}` : `${path}?${qs}`
}

function isSafeAppPath(path: string): boolean {
  if (!path.startsWith('/') || path.startsWith('//')) {
    return false
  }

  // Block traversal and scheme smuggling in the path segment.
  if (path.includes('..') || path.includes('\\') || path.includes(':')) {
    return false
  }

  return true
}

function isPluginDeepLinkHost(host: string): boolean {
  return /^[a-z0-9][a-z0-9-]*$/.test(host) && !RESERVED_DEEP_LINK_KINDS.has(host)
}

/** Normalize a string target to a hash-router path, or null. */
export function normalizeZavorthOpenString(raw: string): string | null {
  const trimmed = raw.trim()

  if (!trimmed) {
    return null
  }

  // Hash-router path (/foo or #/foo).
  const hashStripped = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed

  if (hashStripped.startsWith('/')) {
    const [pathname, search] = hashStripped.split('?')

    return isSafeAppPath(pathname) ? appendSearch(pathname, search ? new URLSearchParams(search) : undefined) : null
  }

  // Deep link (zavorth://...).
  let parsed: URL

  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }

  if (parsed.protocol !== ZAVORTH_PROTOCOL) {
    return null
  }

  const host = parsed.hostname.toLowerCase()

  if (host === 'open') {
    const candidate = `/${parsed.pathname.replace(/^\/+/, '')}`

    if (!isSafeAppPath(candidate) || candidate === '/') {
      return null
    }

    return appendSearch(candidate, parsed.searchParams)
  }

  if (isPluginDeepLinkHost(host)) {
    const subpath = parsed.pathname.replace(/^\/+/, '')
    const candidate = subpath ? `/${host}/${subpath}` : `/${host}`

    if (!isSafeAppPath(candidate)) {
      return null
    }

    return appendSearch(candidate, parsed.searchParams)
  }

  return null
}

export const normalizeHermesOpenString = normalizeZavorthOpenString

/** Resolve any supported activate/open target to a hash-router path, or null. */
export function resolveZavorthOpenPath(target: ZavorthOpenTarget | null | undefined): string | null {
  if (target == null) {
    return null
  }

  if (typeof target === 'string') {
    return normalizeZavorthOpenString(target)
  }

  if (typeof target !== 'object') {
    return null
  }

  if ('href' in target && typeof target.href === 'string') {
    return normalizeZavorthOpenString(target.href)
  }

  if ('path' in target && typeof target.path === 'string') {
    const base = normalizeZavorthOpenString(target.path)

    if (!base) {
      return null
    }

    return appendSearch(base, target.params)
  }

  return null
}

export const resolveHermesOpenPath = resolveZavorthOpenPath

/**
 * Build a navigate path from a parsed deep-link payload
 * (`zavorth://<kind>/<name>?…` → kind/name/params).
 */
export function pathFromZavorthDeepLink(kind: string, name: string, params: Record<string, string> = {}): string | null {
  if (!kind || !name) {
    return null
  }

  if (kind === 'open') {
    return resolveZavorthOpenPath({ path: `/${name.replace(/^\//, '')}`, params })
  }

  if (!isPluginDeepLinkHost(kind)) {
    return null
  }

  return resolveZavorthOpenPath({ path: `/${kind}/${name.replace(/^\//, '')}`, params })
}

export const pathFromHermesDeepLink = pathFromZavorthDeepLink

/** Convenience for `zavorth://open/<name>?…` payloads. */
export function pathFromOpenDeepLink(name: string, params: Record<string, string> = {}): string | null {
  return pathFromZavorthDeepLink('open', name, params)
}

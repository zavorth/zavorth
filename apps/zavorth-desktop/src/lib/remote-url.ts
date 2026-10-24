const EXPLICIT_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i

export function coerceRemoteUrlScheme(rawUrl: string): string {
  const sanitized = String(rawUrl || '').trim()

  if (!sanitized || EXPLICIT_SCHEME_PATTERN.test(sanitized)) {
    return sanitized
  }

  return `http://${sanitized}`
}

const PROTOCOL_PREFIX_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i

export function coerceRemoteUrlScheme(rawUrl: string): string {
  const sanitized = String(rawUrl || '').trim()

  if (!sanitized || PROTOCOL_PREFIX_PATTERN.test(sanitized)) {
    return sanitized
  }

  return `http://${sanitized}`
}

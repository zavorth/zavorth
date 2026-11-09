export const SESSION_REF_RE = /(?<![\w/])(?<!]\()@session:(`[^`\n]+`|"[^"\n]+"|'[^'\n]+'|\S+)/g

const TRAILING_PUNCTUATION_PATTERN = /[,.;:!?)\]}]+$/

function extractEnclosedQuotes(sourceText: string): string | null {
  if (sourceText.length < 2) {
    return null
  }

  const startChar = sourceText[0]
  const endChar = sourceText[sourceText.length - 1]

  if (
    (startChar === '`' && endChar === '`') ||
    (startChar === '"' && endChar === '"') ||
    (startChar === "'" && endChar === "'")
  ) {
    return sourceText.slice(1, -1)
  }

  return null
}

export function splitSessionRefValue(raw: string): { trailing: string; value: string } {
  const quoted = extractEnclosedQuotes(raw)
  if (quoted !== null) {
    return { trailing: '', value: quoted }
  }

  const cleaned = raw.replace(TRAILING_PUNCTUATION_PATTERN, '')
  return {
    trailing: raw.slice(cleaned.length),
    value: cleaned
  }
}

export function parseSessionRefValue(rawInput: string): { profile?: string; sessionId: string } {
  const normalized = rawInput.trim()
  const separatorPos = normalized.indexOf('/')

  if (separatorPos === -1) {
    return { sessionId: normalized }
  }

  const extractedProfile = normalized.slice(0, separatorPos).trim()
  const extractedSessionId = normalized.slice(separatorPos + 1).trim()

  return extractedSessionId
    ? { profile: extractedProfile || undefined, sessionId: extractedSessionId }
    : { sessionId: normalized }
}

export function sessionRefCacheKey(referenceValue: string): string {
  const { profile, sessionId } = parseSessionRefValue(referenceValue)
  if (!sessionId) {
    return ''
  }
  return `${profile ?? ''}/${sessionId}`
}

export function sessionRefFallbackLabel(referenceValue: string): string {
  const { sessionId } = parseSessionRefValue(referenceValue)
  if (!sessionId) {
    return referenceValue
  }

  return sessionId.length > 10 ? `${sessionId.slice(0, 8)}…` : sessionId
}

export function sessionMarkdownHref(referenceValue: string): string {
  return `#session/${encodeURIComponent(referenceValue)}`
}

export function sessionRefFromMarkdownHref(href?: string): string | null {
  if (!href || !href.startsWith('#session/')) {
    return null
  }

  try {
    const rawEncoded = href.slice('#session/'.length)
    const decoded = decodeURIComponent(rawEncoded)
    return decoded.length > 0 ? decoded : null
  } catch {
    return null
  }
}

export function linkifySessionRefs(content: string): string {
  if (!content.includes('@session:')) {
    return content
  }

  return content.replace(SESSION_REF_RE, (fullMatch, token: string) => {
    const { trailing, value } = splitSessionRefValue(token)
    const parsed = parseSessionRefValue(value)

    if (!parsed.sessionId) {
      return fullMatch
    }

    const fallbackLabel = sessionRefFallbackLabel(value).replace(/[[\]\\]/g, '\\$&')
    const targetHref = sessionMarkdownHref(value)

    return `[${fallbackLabel}](${targetHref})${trailing}`
  })
}

export const SESSION_REF_RE = /(?<![\w/])(?<!]\()@session:(`[^`\n]+`|"[^"\n]+"|'[^'\n]+'|\S+)/g

const TRAILING_PUNCTUATION_PATTERN = /[,.;:!?)\]}]+$/

function stripBoundaryQuotes(rawCandidate: string): string | null {
  if (rawCandidate.length < 2) {
    return null
  }

  const initialChar = rawCandidate[0]
  const terminalChar = rawCandidate[rawCandidate.length - 1]

  const isFencedWithBackticks = initialChar === '`' && terminalChar === '`'
  const isFencedWithDoubleQuotes = initialChar === '"' && terminalChar === '"'
  const isFencedWithSingleQuotes = initialChar === "'" && terminalChar === "'"

  if (isFencedWithBackticks || isFencedWithDoubleQuotes || isFencedWithSingleQuotes) {
    return rawCandidate.slice(1, -1)
  }

  return null
}

export function splitSessionRefValue(rawFragment: string): { trailing: string; value: string } {
  const stripped = stripBoundaryQuotes(rawFragment)

  if (stripped !== null) {
    return { trailing: '', value: stripped }
  }

  const sanitizedCore = rawFragment.replace(TRAILING_PUNCTUATION_PATTERN, '')
  return {
    trailing: rawFragment.slice(sanitizedCore.length),
    value: sanitizedCore
  }
}

export function parseSessionRefValue(referenceText: string): { profile?: string; sessionId: string } {
  const normalized = referenceText.trim()
  const separatorPosition = normalized.indexOf('/')

  if (separatorPosition === -1) {
    return { sessionId: normalized }
  }

  const extractedProfile = normalized.slice(0, separatorPosition).trim()
  const extractedSession = normalized.slice(separatorPosition + 1).trim()

  return extractedSession
    ? { profile: extractedProfile || undefined, sessionId: extractedSession }
    : { sessionId: normalized }
}

export function sessionRefCacheKey(referenceText: string): string {
  const parsed = parseSessionRefValue(referenceText)
  return parsed.sessionId ? `${parsed.profile ?? ''}/${parsed.sessionId}` : ''
}

export function sessionRefFallbackLabel(referenceText: string): string {
  const parsed = parseSessionRefValue(referenceText)

  if (!parsed.sessionId) {
    return referenceText
  }

  return parsed.sessionId.length > 10
    ? `${parsed.sessionId.slice(0, 8)}…`
    : parsed.sessionId
}

export function sessionMarkdownHref(referenceText: string): string {
  return `#session/${encodeURIComponent(referenceText)}`
}

export function sessionRefFromMarkdownHref(candidateHref?: string): string | null {
  if (!candidateHref || !candidateHref.startsWith('#session/')) {
    return null
  }

  try {
    return decodeURIComponent(candidateHref.slice('#session/'.length)) || null
  } catch {
    return null
  }
}

export function linkifySessionRefs(content: string): string {
  if (!content.includes('@session:')) {
    return content
  }

  return content.replace(SESSION_REF_RE, (originalMatch, matchedPayload: string) => {
    const { trailing, value } = splitSessionRefValue(matchedPayload)
    const { sessionId } = parseSessionRefValue(value)

    if (!sessionId) {
      return originalMatch
    }

    const escapedLabel = sessionRefFallbackLabel(value).replace(/[[\]\\]/g, '\\$&')
    return `[${escapedLabel}](${sessionMarkdownHref(value)})${trailing}`
  })
}

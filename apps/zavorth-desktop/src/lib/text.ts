export function asText(value: unknown): string {
  if (typeof value === 'string') {
    return value
  }
  if (value === null || value === undefined) {
    return ''
  }
  return String(value)
}

export function includesQuery(target: unknown, queryText: string): boolean {
  return asText(target).toLowerCase().includes(queryText.toLowerCase())
}

export function prettyName(identifier: string): string {
  return identifier
    .replace(/_/g, ' ')
    .replace(/\b[a-z]/g, character => character.toUpperCase())
}

export function normalize(value: unknown): string {
  return asText(value).trim().toLowerCase()
}

export function capitalize(text: string): string {
  if (!text) {
    return ''
  }
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function firstStringField(record: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const raw = record[key]
    if (typeof raw === 'string') {
      const trimmed = raw.trim()
      if (trimmed.length > 0) {
        return trimmed
      }
    }
  }
  return ''
}

export function searchFold(value: unknown): string {
  return asText(value).toLowerCase().replace(/[-_.]/g, ' ')
}

export function foldIncludes(candidateText: unknown, searchQuery: unknown): boolean {
  const foldedCandidate = searchFold(candidateText)
  const foldedQuery = searchFold(searchQuery)
  return foldedCandidate.includes(foldedQuery)
}

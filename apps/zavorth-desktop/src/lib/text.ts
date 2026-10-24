/**
 * Zavorth String & Search Utilities.
 * Unified text transformation and query matching helpers across the workbench.
 */

export function asText(input: unknown): string {
  if (typeof input === 'string') return input
  if (input === null || input === undefined) return ''
  return String(input)
}

export function includesQuery(source: unknown, query: string): boolean {
  return asText(source).toLowerCase().includes(query)
}

export function prettyName(identifier: string): string {
  return identifier
    .replace(/_/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase())
}

export function normalize(value: unknown): string {
  return asText(value).trim().toLowerCase()
}

export function capitalize(content: string): string {
  if (!content) return ''
  return content.charAt(0).toUpperCase() + content.slice(1)
}

export function firstStringField(record: Record<string, unknown>, candidateKeys: readonly string[]): string {
  for (const key of candidateKeys) {
    const candidate = record[key]
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim()
    }
  }
  return ''
}

export function searchFold(raw: unknown): string {
  return asText(raw).toLowerCase().replace(/[-_.]/g, ' ')
}

export function foldIncludes(candidateText: unknown, queryText: unknown): boolean {
  return searchFold(candidateText).includes(searchFold(queryText))
}

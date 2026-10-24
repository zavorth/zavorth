type ToolLike = {
  result?: unknown
  toolName?: unknown
  type?: unknown
}

type TextLike = {
  text?: unknown
  type?: unknown
}

const PRIMARY_IMAGE_KEYS = ['host_image', 'image'] as const
const ALL_IMAGE_ECHO_KEYS = ['host_image', 'image', 'agent_visible_image'] as const

function parseRecordPayload(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }

  if (typeof value !== 'string' || !value.trim()) {
    return null
  }

  try {
    const json = JSON.parse(value)
    return json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function extractNonEmptyStrings(record: Record<string, unknown>, keys: readonly string[]): string[] {
  return keys
    .map(k => record[k])
    .filter((val): val is string => typeof val === 'string' && val.trim().length > 0)
}

function escapeRegexCharacters(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function deduplicateStrings(items: string[]): string[] {
  return [...new Set(items.filter(Boolean))]
}

function inspectImageGenerationPart(part: ToolLike): Record<string, unknown> | null {
  if (part.type !== 'tool-call' || part.toolName !== 'image_generate') {
    return null
  }

  const payload = parseRecordPayload(part.result)
  return payload && payload.success !== false ? payload : null
}

export function generatedImageFromResult(result: unknown): string | null {
  const payload = parseRecordPayload(result)
  if (!payload || payload.success === false) {
    return null
  }

  return extractNonEmptyStrings(payload, PRIMARY_IMAGE_KEYS)[0] ?? null
}

export function generatedImageEchoSources(parts: readonly ToolLike[]): string[] {
  const results: string[] = []

  for (const part of parts) {
    const payload = inspectImageGenerationPart(part)
    if (payload) {
      results.push(...extractNonEmptyStrings(payload, ALL_IMAGE_ECHO_KEYS))
    }
  }

  return deduplicateStrings(results)
}

export function stripGeneratedImageEchoes(text: string, sources: readonly string[]): string {
  if (!text || sources.length === 0) {
    return text
  }

  let sanitized = text
    .replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, '')
    .replace(/\[[^\]\n]*\]\(\s*#media:[^)\n]*\)/g, '')

  for (const source of deduplicateStrings([...sources])) {
    const pattern = new RegExp(String.raw`(^|[\s([{])<?${escapeRegexCharacters(source)}>?(?=$|[\s)\]},.!?])`, 'g')
    sanitized = sanitized.replace(pattern, '$1')
  }

  return sanitized
}

export function dedupeGeneratedImageEchoesInParts<T extends TextLike & ToolLike>(parts: T[]): T[] {
  const sources = generatedImageEchoSources(parts)

  if (sources.length === 0) {
    return parts
  }

  return parts
    .map(part => {
      if (part.type === 'text' && typeof part.text === 'string') {
        return { ...part, text: stripGeneratedImageEchoes(part.text, sources) }
      }
      return part
    })
    .filter(part => part.type !== 'text' || (typeof part.text === 'string' && part.text.trim().length > 0))
}

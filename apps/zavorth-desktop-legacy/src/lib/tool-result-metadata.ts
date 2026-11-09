export interface ToolResultMetadata {
  duration_s?: number
  error?: string | boolean
  inline_diff?: string
  message?: string
  preview?: string
  summary?: string
  todos?: unknown
}

export interface ToolResultSource {
  result?: unknown
  toolResultMetadata?: ToolResultMetadata
}

export function toolResultRecord(source: ToolResultSource): Record<string, unknown> {
  let parsedValue = source.result

  if (typeof parsedValue === 'string') {
    try {
      parsedValue = JSON.parse(parsedValue)
    } catch {
      parsedValue = undefined
    }
  }

  const record =
    parsedValue && typeof parsedValue === 'object' && !Array.isArray(parsedValue)
      ? (parsedValue as Record<string, unknown>)
      : {}

  return { ...source.toolResultMetadata, ...record }
}

export function envelopeErrorText(metadata: ToolResultMetadata | undefined): string {
  const errorDescription =
    typeof metadata?.error === 'string' ? metadata.error : metadata?.message

  return errorDescription?.trim() ?? ''
}

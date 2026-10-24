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

export function toolResultRecord(sourceDescriptor: ToolResultSource): Record<string, unknown> {
  let parsedPayload = sourceDescriptor.result

  if (typeof parsedPayload === 'string') {
    try {
      parsedPayload = JSON.parse(parsedPayload)
    } catch {
      parsedPayload = undefined
    }
  }

  const normalizedObject =
    parsedPayload && typeof parsedPayload === 'object' && !Array.isArray(parsedPayload)
      ? (parsedPayload as Record<string, unknown>)
      : {}

  return { ...sourceDescriptor.toolResultMetadata, ...normalizedObject }
}

export function envelopeErrorText(metadataDescriptor: ToolResultMetadata | undefined): string {
  const extracted =
    typeof metadataDescriptor?.error === 'string'
      ? metadataDescriptor.error
      : metadataDescriptor?.message

  return extracted?.trim() ?? ''
}

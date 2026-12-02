/**
 * Provider usage metadata normalisation.
 *
 * Different provider SDKs publish cache-write counters under different
 * metadata keys. The session layer consumes one number; this boundary owns the
 * vendor-specific lookup.
 */

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined
}

function asNumber(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

export function usageCacheWriteTokens(metadata: unknown): number | undefined {
  const providers = asRecord(metadata)
  if (!providers) return undefined

  const anthropic = asRecord(providers["anthropic"])
  const vertex = asRecord(providers["vertex"])
  const bedrock = asRecord(asRecord(providers["bedrock"])?.["usage"])
  const venice = asRecord(asRecord(providers["venice"])?.["usage"])

  return (
    asNumber(anthropic?.["cacheCreationInputTokens"]) ??
    asNumber(vertex?.["cacheCreationInputTokens"]) ??
    asNumber(bedrock?.["cacheWriteInputTokens"]) ??
    asNumber(venice?.["cacheCreationInputTokens"])
  )
}

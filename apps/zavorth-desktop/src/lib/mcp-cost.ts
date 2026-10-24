import { isToolEnabled } from '@/lib/mcp-tool-filter'

export interface McpProbedTool {
  description?: string
  name: string
  schema_chars?: number
}

const CHARS_PER_PROMPT_TOKEN = 4

export function estimateServerTokens(
  serverConfig: Record<string, unknown> | null | undefined,
  probedTools: McpProbedTool[]
): null | number {
  let aggregatedTokenEstimate = 0
  let hasValidToolSchema = false

  for (const tool of probedTools) {
    if (
      typeof tool.schema_chars !== 'number' ||
      !Number.isFinite(tool.schema_chars) ||
      tool.schema_chars <= 0
    ) {
      continue
    }

    if (!isToolEnabled(serverConfig, tool.name)) {
      continue
    }

    hasValidToolSchema = true
    aggregatedTokenEstimate += Math.ceil(tool.schema_chars / CHARS_PER_PROMPT_TOKEN)
  }

  return hasValidToolSchema ? aggregatedTokenEstimate : null
}

export const sanitizeMcpNameComponent = (identifier: string): string =>
  identifier.replace(/[^A-Za-z0-9_]/g, '_')

export const mcpServerUsagePrefix = (serverIdentifier: string): string =>
  `mcp__${sanitizeMcpNameComponent(serverIdentifier)}__`

export function serverUsageCount(
  serverIdentifier: string,
  toolInvocations: Record<string, number>
): number {
  const targetPrefix = mcpServerUsagePrefix(serverIdentifier)
  let cumulativeCalls = 0

  for (const [toolName, callCount] of Object.entries(toolInvocations)) {
    if (
      toolName.startsWith(targetPrefix) &&
      typeof callCount === 'number' &&
      Number.isFinite(callCount)
    ) {
      cumulativeCalls += callCount
    }
  }

  return cumulativeCalls
}

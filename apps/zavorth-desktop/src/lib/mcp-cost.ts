import { isToolEnabled } from '@/lib/mcp-tool-filter'

export interface McpProbedTool {
  description?: string
  name: string
  schema_chars?: number
}

export function estimateServerTokens(
  serverConfig: Record<string, unknown> | null | undefined,
  probedTools: McpProbedTool[]
): number | null {
  let accumulatedTokens = 0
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
    accumulatedTokens += Math.ceil(tool.schema_chars / 4)
  }

  return hasValidToolSchema ? accumulatedTokens : null
}

export const sanitizeMcpNameComponent = (rawIdentifier: string): string =>
  rawIdentifier.replace(/[^A-Za-z0-9_]/g, '_')

export const mcpServerUsagePrefix = (serverIdentifier: string): string =>
  `mcp__${sanitizeMcpNameComponent(serverIdentifier)}__`

export function serverUsageCount(
  serverName: string,
  usageRegistry: Record<string, number>
): number {
  const targetPrefix = mcpServerUsagePrefix(serverName)
  let totalUsageCalls = 0

  for (const [toolIdentifier, invocationCount] of Object.entries(usageRegistry)) {
    if (
      toolIdentifier.startsWith(targetPrefix) &&
      typeof invocationCount === 'number' &&
      Number.isFinite(invocationCount)
    ) {
      totalUsageCalls += invocationCount
    }
  }

  return totalUsageCalls
}

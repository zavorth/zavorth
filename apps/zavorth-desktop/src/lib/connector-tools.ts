import { isRecord } from '@assistant-ui/core/internal'
import type { ToolCallMessagePart } from '@assistant-ui/react'

import type { ChatMessage } from '@/lib/chat-messages'

export function latestConnectorPart(messages: ChatMessage[]) {
  return messages
    .flatMap(msg => msg.parts)
    .filter(part => {
      if (part.type !== 'tool-call') {
        return false
      }

      if (part.toolName === 'manage_connections') {
        const payload = recordOf(part.args)
        return (
          (payload.action ?? 'status') !== 'status' ||
          (Array.isArray(payload.connectors) && payload.connectors.length > 0)
        )
      }

      return connectorCalls(part.toolName, part.args).length > 0
    })
    .at(-1)
}

export interface McpTarget {
  name: string
  action: 'authorize' | 'enable' | 'install'
}

const SUPPORTED_MCP_ACTIONS: readonly McpTarget['action'][] = ['install', 'enable', 'authorize']

export function mcpTargets(toolName: string, args: ToolCallMessagePart['result']): McpTarget[] {
  if (toolName !== 'manage_connections') {
    return []
  }

  const payload = recordOf(args)
  const resolvedAction = SUPPORTED_MCP_ACTIONS.find(a => a === payload.action) ?? 'install'

  if (!Array.isArray(payload.connectors)) {
    return []
  }

  return payload.connectors.flatMap(entry => {
    const candidateName = isRecord(entry) && entry.mcp === true ? connectorText(entry.name)?.trim() : undefined
    return candidateName ? [{ action: resolvedAction, name: candidateName.toLowerCase() }] : []
  })
}

export type ConnectionStatus =
  | 'active'
  | 'initiated'
  | 'failed'
  | 'expired'
  | 'revoked'
  | 'inactive'
  | 'initializing'

const VALID_STATUSES: readonly ConnectionStatus[] = [
  'active',
  'initiated',
  'failed',
  'expired',
  'revoked',
  'inactive',
  'initializing'
]

const isConnectionStatus = (val: string): val is ConnectionStatus =>
  VALID_STATUSES.some(status => status === val)

export interface ConnectorRow {
  connector: string
  connected?: boolean
  enabled?: boolean
  connectionStatus?: ConnectionStatus
  name?: string
  description?: string
}

export function connectorText(value: ToolCallMessagePart['result']): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export const recordOf = (value: ToolCallMessagePart['result']): ToolCallMessagePart['args'] => {
  const textVal = connectorText(value)

  if (textVal !== undefined) {
    try {
      return recordOf(JSON.parse(textVal))
    } catch {
      return {}
    }
  }

  return isRecord(value) ? (value as ToolCallMessagePart['args']) : {}
}

const COMMON_CONNECTOR_NAMES: Record<string, string> = {
  discord: 'Discord',
  figma: 'Figma',
  github: 'GitHub',
  gmail: 'Gmail',
  googlecalendar: 'Google Calendar',
  googledocs: 'Google Docs',
  googledrive: 'Google Drive',
  jira: 'Jira',
  linear: 'Linear',
  notion: 'Notion',
  outlook: 'Outlook',
  slack: 'Slack',
  stripe_mcp: 'Stripe',
  todoist: 'Todoist'
}

export function connectorTitle(slug: string): string {
  return COMMON_CONNECTOR_NAMES[slug] ?? slug.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

export function connectorToolName(name: string): { connector: string; action: string } | null {
  const matched = /^connectors__([a-z0-9_-]+)__(.+)$/i.exec(name)
  return matched ? { action: matched[2].replace(/_/g, ' ').toLowerCase(), connector: matched[1] } : null
}

interface ConnectorCall {
  name: string
  arguments: ToolCallMessagePart['result']
}

export function connectorCalls(name: string, args: ToolCallMessagePart['result']): ConnectorCall[] {
  if (connectorToolName(name)) {
    return [{ arguments: args, name }]
  }

  if (name !== 'tool_call') {
    return []
  }

  const payload = recordOf(args)
  const callsArray = Array.isArray(payload.calls) ? payload.calls : [payload]

  return callsArray.flatMap(item => {
    const callRecord = recordOf(item)
    const targetName = connectorText(callRecord.name)

    return targetName !== undefined && connectorToolName(targetName)
      ? [{ arguments: callRecord.arguments, name: targetName }]
      : []
  })
}

export function connectionRows(
  args: ToolCallMessagePart['result'],
  result: ToolCallMessagePart['result']
): ConnectorRow[] {
  const inputPayload = recordOf(args)
  const resultPayload = recordOf(result)
  const rowMap = new Map<string, ConnectorRow>()

  const ingestConnectorItem = (item: ToolCallMessagePart['result']) => {
    const textSlug = connectorText(item)

    if (textSlug !== undefined) {
      if (/^[a-z0-9_-]+$/i.test(textSlug)) {
        rowMap.set(textSlug, rowMap.get(textSlug) ?? { connector: textSlug })
      }
      return
    }

    const itemRecord = recordOf(item)
    const slug = connectorText(itemRecord.connector)

    if (slug === undefined || !/^[a-z0-9_-]+$/i.test(slug)) {
      return
    }

    const currentEntry: ConnectorRow = { ...rowMap.get(slug), connector: slug }

    if (typeof itemRecord.connected === 'boolean') {
      currentEntry.connected = itemRecord.connected
    }

    if (typeof itemRecord.enabled === 'boolean') {
      currentEntry.enabled = itemRecord.enabled
    }

    const statusVal = connectorText(itemRecord.connectionStatus)
    if (statusVal && isConnectionStatus(statusVal)) {
      currentEntry.connectionStatus = statusVal
    }

    for (const key of ['name', 'description'] as const) {
      const text = connectorText(itemRecord[key])
      if (text !== undefined) {
        currentEntry[key] = text
      }
    }

    rowMap.set(slug, currentEntry)
  }

  if (Array.isArray(inputPayload.connectors)) {
    inputPayload.connectors.forEach(ingestConnectorItem)
  } else if (connectorText(inputPayload.connectors) !== undefined) {
    ingestConnectorItem(inputPayload.connectors)
  }

  for (const bucketKey of ['connectors', 'results', 'pending']) {
    if (Array.isArray(resultPayload[bucketKey])) {
      resultPayload[bucketKey].forEach(ingestConnectorItem)
    }
  }

  return [...rowMap.values()]
}

export function connectorAuthorizationUrl(value: ToolCallMessagePart['result']): string | null {
  const textValue = connectorText(value)
  if (textValue === undefined) {
    return null
  }

  try {
    const parsedUrl = new URL(textValue)
    return parsedUrl.protocol === 'https:' && !parsedUrl.username && !parsedUrl.password ? textValue : null
  } catch {
    return null
  }
}

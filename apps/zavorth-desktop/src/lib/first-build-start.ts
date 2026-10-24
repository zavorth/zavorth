import type { ChatMessagePart } from '@/lib/chat-messages'
import { connectorAuthorizationUrl, connectorTitle, recordOf } from '@/lib/connector-tools'
import type { FirstBuildConnectorRow } from '@/store/first-build-connectors'

function formatConnectorNames(names: string[]): string {
  if (names.length === 0) {
    return ''
  }
  if (names.length === 1) {
    return names[0]
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export function buildConnectionStartMessage(rows: readonly FirstBuildConnectorRow[]): string {
  const activeConnectors = rows.filter(r => r.phase === 'connected').map(r => connectorTitle(r.connector))
  const skippedConnectors = rows.filter(r => r.phase !== 'connected').map(r => connectorTitle(r.connector))

  const connectedText = activeConnectors.length
    ? `Start with ${formatConnectorNames(activeConnectors)} connected.`
    : 'Start without connections.'

  const skippedText = skippedConnectors.length
    ? ` I skipped ${formatConnectorNames(skippedConnectors)}.`
    : ''

  return `${connectedText}${skippedText}`
}

export function canStartWithConnections(part: ChatMessagePart): boolean {
  if (part.type !== 'tool-call' || part.toolName !== 'manage_connections') {
    return false
  }

  const payload = recordOf(part.args)
  const resultPayload = recordOf(part.result)

  if (payload.action === 'wait') {
    return (part.result === undefined && part.completedAt === undefined) || resultPayload.status === 'pending'
  }

  return (
    payload.action === 'connect' &&
    Array.isArray(resultPayload.results) &&
    resultPayload.results.some(item => {
      const entry = recordOf(item)
      return entry.status === 'initiated' && connectorAuthorizationUrl(entry.connect_url) !== null
    })
  )
}

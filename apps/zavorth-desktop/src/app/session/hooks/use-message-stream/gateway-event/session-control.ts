import { applySessionControlUpdate } from '@/store/session-control'

import type { GatewayEventContext } from './types'

export function handleControlEvent(context: GatewayEventContext): boolean {
  const { event, payload, sessionId } = context

  if (event.type !== 'session.control.update') {
    return false
  }

  if (!sessionId) {
    return true
  }

  const controlPayload =
    payload && typeof payload === 'object' ? (payload as { control?: unknown }).control : undefined

  applySessionControlUpdate(sessionId, controlPayload)
  return true
}

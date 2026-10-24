import { writeAgentTerminalChunk } from '@/app/right-sidebar/terminal/agent-terminal-stream'
import { closeAgentTerminalByProc } from '@/app/right-sidebar/terminal/terminals'
import { applyDesktopLayoutPreset, revealDesktopPane } from '@/store/pane-focus'
import { recordAgentReaction } from '@/store/reactions-local'
import { setMessages } from '@/store/session'
import { $tipsEnabled, type ActiveTip, showTip } from '@/store/tips'

import type { GatewayEventContext } from './types'

export function handleDesktopBridgeEvent(context: GatewayEventContext): boolean {
  const { event, payload, isActiveEvent } = context

  if (event.type === 'agent.terminal.output') {
    const processId = typeof payload?.process_id === 'string' ? payload.process_id : ''
    const chunkData = typeof payload?.chunk === 'string' ? payload.chunk : ''
    writeAgentTerminalChunk(processId, chunkData)
    return true
  }

  if (event.type === 'terminal.close') {
    const targetProcessId = typeof payload?.process_id === 'string' ? payload.process_id : ''
    closeAgentTerminalByProc(targetProcessId)
    return true
  }

  if (event.type === 'tip.show') {
    const selectorQuery = typeof payload?.selector === 'string' ? payload.selector : ''
    const tipMessage = typeof payload?.text === 'string' ? payload.text : ''

    if ($tipsEnabled.get() && isActiveEvent && selectorQuery && tipMessage) {
      showTip({
        side: (payload?.side as ActiveTip['side']) ?? 'top',
        targets: [selectorQuery],
        text: tipMessage,
        title: typeof payload?.title === 'string' ? payload.title : undefined
      })
    }
    return true
  }

  if (event.type === 'pane.reveal') {
    if (isActiveEvent) {
      const paneTarget = typeof payload?.pane === 'string' ? payload.pane : ''
      revealDesktopPane(paneTarget)
    }
    return true
  }

  if (event.type === 'layout.apply') {
    if (isActiveEvent) {
      const presetId = typeof payload?.preset === 'string' ? payload.preset : ''
      applyDesktopLayoutPreset(presetId)
    }
    return true
  }

  if (event.type === 'message.reaction') {
    const targetRowId = payload?.row_id

    if (typeof targetRowId === 'number') {
      const reactionIcons = Array.isArray(payload?.reactions) ? payload.reactions : []
      const authorRole = payload?.role === 'assistant' ? 'assistant' : 'user'

      setMessages(existingMessages => {
        const matchingMessageIndex = existingMessages.findIndex(msg => msg.rowId === targetRowId)

        if (matchingMessageIndex !== -1) {
          recordAgentReaction(targetRowId, reactionIcons)
          return existingMessages.map(msg =>
            msg.rowId === targetRowId ? { ...msg, reactions: reactionIcons } : msg
          )
        }

        const optimisticIndex = existingMessages.findLastIndex(
          msg => msg.role === authorRole && msg.rowId === undefined
        )

        if (optimisticIndex === -1) {
          return existingMessages
        }

        recordAgentReaction(targetRowId, reactionIcons)
        return existingMessages.map((msg, index) =>
          index === optimisticIndex ? { ...msg, rowId: targetRowId, reactions: reactionIcons } : msg
        )
      })
    }
    return true
  }

  return false
}

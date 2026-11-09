import type { ToolCallLike } from './run-summary'

export const isApprovalActivity = (tool: ToolCallLike): boolean =>
  tool.toolName === 'terminal' || tool.toolName === 'execute_code'

export function isCurrentTurnMessage(
  messages: readonly { id: string; role: string }[],
  messageId: string
): boolean {
  for (let idx = messages.length - 1; idx >= 0; idx--) {
    const item = messages[idx]

    if (item.id === messageId) {
      return item.role === 'assistant'
    }

    if (item.role === 'user') {
      return false
    }
  }

  return false
}

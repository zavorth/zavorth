import type { ReactNode } from 'react'

export const CHAT_EMPTY_AREA = 'chat.empty'

export interface ChatEmptyProps {
  sessionId: string
}

export interface ChatEmptyContribution {
  render: (props: ChatEmptyProps) => ReactNode
}

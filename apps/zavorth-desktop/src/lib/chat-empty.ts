/**
 * Zavorth Chat Empty Slate Contribution Contract.
 * Extension slot allowing custom identity screens or agent intros when a session has zero transcript turns.
 */

import type { ReactNode } from 'react'

export const CHAT_EMPTY_AREA = 'chat.empty'

export interface ChatEmptyProps {
  sessionId: string
}

export interface ChatEmptyContribution {
  render: (props: ChatEmptyProps) => ReactNode
}

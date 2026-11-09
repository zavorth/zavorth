import type { FC } from 'react'
import { useMemo } from 'react'

import { useContributions } from '@/contrib'
import { ContribBoundary, ContribRender } from '@/contrib/react/boundary'
import { CHAT_EMPTY_AREA, type ChatEmptyContribution } from '@/lib/chat-empty'

interface ChatEmptyEntryProps {
  id: string
  render: ChatEmptyContribution['render']
  sessionId: string
}

const ChatEmptyEntry: FC<ChatEmptyEntryProps> = ({ id, render, sessionId }) => {
  const renderEmptyComponent = useMemo(() => () => render({ sessionId }), [render, sessionId])

  return (
    <ContribBoundary id={id}>
      <ContribRender render={renderEmptyComponent} />
    </ContribBoundary>
  )
}

export const ChatEmptySlot: FC<{ sessionId: string }> = ({ sessionId }) => {
  const registeredContributions = useContributions(CHAT_EMPTY_AREA)

  return (
    <>
      {registeredContributions.map(contribution => {
        const renderMethod = (contribution.data as ChatEmptyContribution | undefined)?.render

        return renderMethod ? (
          <ChatEmptyEntry
            id={contribution.id}
            key={contribution.id}
            render={renderMethod}
            sessionId={sessionId}
          />
        ) : null
      })}
    </>
  )
}

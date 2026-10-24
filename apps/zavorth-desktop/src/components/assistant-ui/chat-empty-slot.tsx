import type { FC } from 'react'
import { useMemo } from 'react'

import { useContributions } from '@/contrib'
import { ContribBoundary, ContribRender } from '@/contrib/react/boundary'
import { CHAT_EMPTY_AREA, type ChatEmptyContribution } from '@/lib/chat-empty'

const ChatEmptyEntry: FC<{ id: string; render: ChatEmptyContribution['render']; sessionId: string }> = ({
  id,
  render,
  sessionId
}) => {
  const renderEmptyComponent = useMemo(() => () => render({ sessionId }), [render, sessionId])

  return (
    <ContribBoundary id={id}>
      <ContribRender render={renderEmptyComponent} />
    </ContribBoundary>
  )
}

export const ChatEmptySlot: FC<{ sessionId: string }> = ({ sessionId }) => {
  const contributions = useContributions(CHAT_EMPTY_AREA)

  return (
    <>
      {contributions.map(contribution => {
        const renderFn = (contribution.data as ChatEmptyContribution | undefined)?.render
        return renderFn ? (
          <ChatEmptyEntry id={contribution.id} key={contribution.id} render={renderFn} sessionId={sessionId} />
        ) : null
      })}
    </>
  )
}

import type { ReactElement } from 'react'
import { ContribBoundary, ContribRender } from './boundary'
import { useContributions } from './use-contributions'

export interface SlotProps {
  area: string
}

export function Slot({ area }: SlotProps): ReactElement | null {
  const contributedItems = useContributions(area)

  if (contributedItems.length === 0) {
    return null
  }

  return (
    <>
      {contributedItems.map(item => (
        <ContribBoundary
          id={item.id}
          key={`${item.source ?? 'core'}:${item.id}`}
          variant="chip"
        >
          {item.render && <ContribRender render={item.render} />}
        </ContribBoundary>
      ))}
    </>
  )
}

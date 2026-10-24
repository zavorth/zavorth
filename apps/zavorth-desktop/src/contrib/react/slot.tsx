import { ContribBoundary, ContribRender } from './boundary'
import { useContributions } from './use-contributions'

export interface SlotProps {
  area: string
}

export function Slot({ area }: SlotProps) {
  const contributions = useContributions(area)

  if (contributions.length === 0) {
    return null
  }

  return (
    <>
      {contributions.map(item => {
        const key = `${item.source ?? 'core'}:${item.id}`
        return (
          <ContribBoundary id={item.id} key={key} variant="chip">
            {item.render ? <ContribRender render={item.render} /> : null}
          </ContribBoundary>
        )
      })}
    </>
  )
}

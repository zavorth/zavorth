import { useStore } from '@nanostores/react'
import { atom, type WritableAtom } from 'nanostores'
import { type ReactNode, useEffect, useRef } from 'react'

import { registry } from '../registry'

interface SubscribedContentProps {
  channel: WritableAtom<ReactNode>
}

function SubscribedContent({ channel }: SubscribedContentProps) {
  const content = useStore(channel)
  return <>{content}</>
}

export interface ContributeProps {
  area: string
  id: string
  order?: number
  children: ReactNode
}

export function Contribute({ area, children, id, order }: ContributeProps) {
  const contentAtom = useRef<WritableAtom<ReactNode>>(null!)

  if (!contentAtom.current) {
    contentAtom.current = atom<ReactNode>(children)
  }

  useEffect(() => {
    contentAtom.current.set(children)
  }, [children])

  useEffect(() => {
    return registry.register({
      area,
      id,
      order,
      render: () => <SubscribedContent channel={contentAtom.current} />
    })
  }, [area, id, order])

  return null
}

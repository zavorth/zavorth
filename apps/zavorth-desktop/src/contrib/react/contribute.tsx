import { useStore } from '@nanostores/react'
import { atom, type WritableAtom } from 'nanostores'
import { type ReactNode, useEffect, useRef } from 'react'
import { registry } from '../registry'

function ProjectedNode({ $node }: { $node: WritableAtom<ReactNode> }) {
  return <>{useStore($node)}</>
}

export interface ContributeProps {
  area: string
  id: string
  order?: number
  children: ReactNode
}

export function Contribute({ area, children, id, order }: ContributeProps): null {
  const nodeAtomRef = useRef<WritableAtom<ReactNode>>(null!)
  nodeAtomRef.current ??= atom<ReactNode>(null)

  useEffect(() => {
    nodeAtomRef.current.set(children)
  })

  useEffect(
    () =>
      registry.register({
        area,
        id,
        order,
        render: () => <ProjectedNode $node={nodeAtomRef.current} />
      }),
    [area, id, order]
  )

  return null
}

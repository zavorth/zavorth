import type { ReactElement } from 'react'
import type { LayoutNode } from '../model'
import { TreeGroup } from './tree-group'
import { TreeSplit } from './tree-split'

export interface TreeNodeProps {
  node: LayoutNode
  parentAxis?: 'column' | 'row'
  railSide?: 'left' | 'right'
  root?: boolean
  rootRow?: boolean
  topEdge?: boolean
  leftEdge?: boolean
  rightEdge?: boolean
}

export function TreeNode({
  node,
  parentAxis,
  railSide,
  root,
  rootRow,
  topEdge = false,
  leftEdge = false,
  rightEdge = false
}: TreeNodeProps): ReactElement {
  if (node.type === 'split') {
    return (
      <TreeSplit
        leftEdge={leftEdge}
        node={node}
        rightEdge={rightEdge}
        root={root}
        rootRow={rootRow}
        topEdge={topEdge}
      />
    )
  }

  return (
    <TreeGroup
      leftEdge={leftEdge}
      node={node}
      parentAxis={parentAxis}
      railSide={railSide}
      rightEdge={rightEdge}
      topEdge={topEdge}
    />
  )
}

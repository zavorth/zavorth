import type { LayoutNode } from '../model'

import { TreeGroup } from './tree-group'
import { TreeSplit } from './tree-split'

export function TreeNode({
  node,
  parentAxis,
  railSide,
  root,
  rootRow,
  topEdge = false,
  leftEdge = false,
  rightEdge = false
}: {
  node: LayoutNode
  parentAxis?: 'column' | 'row'
  railSide?: 'left' | 'right'
  root?: boolean
  rootRow?: boolean
  topEdge?: boolean
  leftEdge?: boolean
  rightEdge?: boolean
}) {
  return node.type === 'split' ? (
    <TreeSplit
      leftEdge={leftEdge}
      node={node}
      rightEdge={rightEdge}
      root={root}
      rootRow={rootRow}
      topEdge={topEdge}
    />
  ) : (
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

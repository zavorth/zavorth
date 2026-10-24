import { useStore } from '@nanostores/react'
import { type ReactNode, useEffect } from 'react'

import { useLayoutEditHotkey } from '../../edit-mode'
import { publishWorkspaceGeometry } from '../../geometry'
import { $layoutTree, trackActiveTreeGroup } from '../store'
import { useTabKeyHints } from '../tab-key-hint-state'
import { ZoneEditor } from '../zone-editor'

import { TreeEditBar } from './edit-bar'
import { FloatingPanes } from './floating-panes'
import { NarrowOverlays } from './narrow-overlays'
import { TreeNode } from './tree-node'

export function LayoutTreeRoot({
  children,
  titlebar = false
}: {
  children?: ReactNode
  titlebar?: boolean
}) {
  const activeTree = useStore($layoutTree)

  useLayoutEditHotkey(true)
  useTabKeyHints()

  useEffect(trackActiveTreeGroup, [])
  useEffect(publishWorkspaceGeometry, [])

  if (!activeTree) {
    return null
  }

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <style>{`@keyframes zavorth-zone-fade { from { opacity: 0.001 } to { opacity: 1 } }`}</style>
      <style>{`
        [data-tree-group] :is(aside, [data-slot=sidebar]) {
          border-left-width: 0;
          border-right-width: 0;
          box-shadow: none;
        }
        [data-tree-group] header[class*="h-(--titlebar-height)"] {
          display: none;
        }
      `}</style>
      <TreeNode
        leftEdge={titlebar}
        node={activeTree}
        rightEdge={titlebar}
        root
        rootRow={activeTree.type === 'split' && activeTree.orientation === 'row'}
        topEdge={titlebar}
      />
      <NarrowOverlays />
      <FloatingPanes />
      <TreeEditBar />
      <ZoneEditor />
      {children}
    </div>
  )
}

import { createDragDropManager, type DragDropManager } from 'dnd-core'
import { HTML5Backend } from 'react-dnd-html5-backend'

let sharedFileTreeDndManager: DragDropManager | null = null

export function getFileTreeDndManager(): DragDropManager {
  if (!sharedFileTreeDndManager) {
    sharedFileTreeDndManager = createDragDropManager(HTML5Backend)
  }
  return sharedFileTreeDndManager
}

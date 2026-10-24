import type { useSensors } from '@dnd-kit/core'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { HTMLAttributes, ReactElement, ReactNode } from 'react'

const VERTICAL_SCROLL_CONSTRAINTS = { threshold: { x: 0, y: 0.2 } }

interface ReorderableListProps {
  children: ReactNode
  ids: string[]
  onReorder: (ids: string[]) => void
  sensors?: ReturnType<typeof useSensors>
}

export function ReorderableList({
  children,
  ids,
  onReorder,
  sensors
}: ReorderableListProps): ReactElement {
  const handleDragEnd = ({ activatorEvent, active, over }: DragEndEvent) => {
    if (!(activatorEvent instanceof KeyboardEvent)) {
      ;(document.activeElement as HTMLElement | null)?.blur()
    }

    if (!over || active.id === over.id) {
      return
    }

    const fromIndex = ids.indexOf(String(active.id))
    const toIndex = ids.indexOf(String(over.id))

    if (fromIndex >= 0 && toIndex >= 0) {
      onReorder(arrayMove(ids, fromIndex, toIndex))
    }
  }

  return (
    <DndContext
      autoScroll={VERTICAL_SCROLL_CONSTRAINTS}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      sensors={sensors}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  )
}

export function useSortableBindings(itemId: string) {
  const { attributes, isDragging, listeners, setNodeRef, transform, transition } = useSortable({ id: itemId })
  const dragHandleProps: HTMLAttributes<HTMLElement> = { ...attributes, ...listeners }

  return {
    dragging: isDragging,
    dragHandleProps,
    ref: setNodeRef,
    reorderable: true as const,
    style: {
      transform: transform ? `translate3d(0px, ${transform.y}px, 0)` : undefined,
      transition: isDragging ? undefined : transition,
      willChange: isDragging ? 'transform' : undefined
    }
  }
}

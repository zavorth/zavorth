/**
 * Zavorth Pointer Drag Ghost Affordance.
 * High-performance DOM chip tracking cursor coordinates during workbench drag-and-drop operations.
 */

const CURSOR_OFFSET_X = 14
const CURSOR_OFFSET_Y = 12

export interface DragGhost {
  moveTo(pointerX: number, pointerY: number): void
  destroy(): void
}

export function createDragGhost(displayLabel: string): DragGhost {
  const ghostElement = document.createElement('div')

  ghostElement.textContent = displayLabel
  ghostElement.style.cssText =
    'position:fixed;left:0;top:0;z-index:9999;pointer-events:none;max-width:16rem;overflow:hidden;' +
    'text-overflow:ellipsis;white-space:nowrap;padding:0.25rem 0.625rem;opacity:0.6;' +
    'background:var(--ui-sidebar-surface-background,var(--dt-card));color:var(--ui-text-primary);' +
    'font-size:0.75rem;font-weight:500;will-change:transform'

  document.body.appendChild(ghostElement)

  return {
    moveTo(pointerX: number, pointerY: number): void {
      ghostElement.style.transform = `translate3d(${pointerX + CURSOR_OFFSET_X}px, ${pointerY + CURSOR_OFFSET_Y}px, 0)`
    },
    destroy(): void {
      ghostElement.remove()
    }
  }
}

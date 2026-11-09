const CURSOR_HORIZONTAL_OFFSET_PX = 14
const CURSOR_VERTICAL_OFFSET_PX = 12

export interface DragGhost {
  moveTo(clientX: number, clientY: number): void
  destroy(): void
}

export function createDragGhost(chipLabel: string): DragGhost {
  const container = document.createElement('div')

  container.textContent = chipLabel
  container.style.cssText =
    'position:fixed;left:0;top:0;z-index:9999;pointer-events:none;max-width:16rem;overflow:hidden;' +
    'text-overflow:ellipsis;white-space:nowrap;padding:0.35rem 0.75rem;opacity:0.85;border-radius:0.75rem;' +
    'border:1px solid rgba(255,255,255,0.12);backdrop-filter:blur(16px);box-shadow:0 8px 32px rgba(0,0,0,0.25);' +
    'background:var(--ui-sidebar-surface-background,var(--dt-card));color:var(--ui-text-primary);' +
    'font-size:0.75rem;font-weight:500;will-change:transform'

  document.body.appendChild(container)

  return {
    moveTo(x: number, y: number) {
      container.style.transform = `translate3d(${x + CURSOR_HORIZONTAL_OFFSET_PX}px, ${y + CURSOR_VERTICAL_OFFSET_PX}px, 0)`
    },
    destroy() {
      container.remove()
    }
  }
}

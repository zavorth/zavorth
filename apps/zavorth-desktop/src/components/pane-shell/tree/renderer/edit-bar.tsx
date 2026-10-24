import { useStore } from '@nanostores/react'
import { type PointerEvent as ReactPointerEvent, useCallback, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { formatCombo } from '@/lib/keybinds/combo'
import { startPointerDrag } from '@/lib/pointer-drag'
import { $bindings, bindingsFor } from '@/store/keybinds'

import { $layoutEditMode } from '../../edit-mode'
import { resetLayoutTree } from '../store'

import { LayoutPicker } from './layout-picker'

let persistedPaletteCoordinates: { x: number; y: number } | null = null

export function TreeEditBar() {
  const { t } = useI18n()
  const isEditModeActive = useStore($layoutEditMode)
  const currentKeybinds = useStore($bindings)
  const [coordinates, setCoordinates] = useState(persistedPaletteCoordinates)
  const cardContainerRef = useRef<HTMLDivElement>(null)
  const activeToggleShortcut = bindingsFor('layout.editMode', currentKeybinds)[0]

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return
    }

    const card = cardContainerRef.current
    const parent = card?.parentElement

    if (!card || !parent) {
      return
    }

    event.preventDefault()

    const cardBounds = card.getBoundingClientRect()
    const offsetX = event.clientX - cardBounds.x
    const offsetY = event.clientY - cardBounds.y

    const onPointerMove = (moveEvent: PointerEvent) => {
      const parentBounds = parent.getBoundingClientRect()

      const nextCoordinates = {
        x: Math.max(4, Math.min(parentBounds.width - cardBounds.width - 4, moveEvent.clientX - parentBounds.x - offsetX)),
        y: Math.max(4, Math.min(parentBounds.height - 40, moveEvent.clientY - parentBounds.y - offsetY))
      }

      persistedPaletteCoordinates = nextCoordinates
      setCoordinates(nextCoordinates)
    }

    startPointerDrag(onPointerMove)
  }, [])

  if (!isEditModeActive) {
    return null
  }

  return (
    <div
      className="absolute z-50 flex w-[26rem] max-w-[calc(100%-2rem)] flex-col rounded-xl border border-(--ui-stroke-secondary) bg-popover text-popover-foreground shadow-2xl [-webkit-app-region:no-drag]"
      ref={cardContainerRef}
      style={
        coordinates
          ? { left: coordinates.x, top: coordinates.y }
          : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
      }
    >
      <header
        className="flex shrink-0 cursor-grab select-none items-start justify-between gap-3 px-4 pb-2 pt-3 active:cursor-grabbing"
        onPointerDown={handlePointerDown}
      >
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{t.zones.editTitle}</h2>
          <p className="text-xs text-muted-foreground/80">
            {t.zones.editHint}{' '}
            {activeToggleShortcut && (
              <kbd className="rounded border border-(--ui-stroke-secondary) bg-foreground/5 px-1 font-mono text-[10px]">
                {formatCombo(activeToggleShortcut)}
              </kbd>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5" onPointerDown={e => e.stopPropagation()}>
          <Button onClick={resetLayoutTree} size="sm" variant="ghost">
            {t.zones.reset}
          </Button>
          <Button onClick={() => $layoutEditMode.set(false)} size="sm" variant="outline">
            {t.common.done}
          </Button>
        </div>
      </header>
      <div className="px-4 pb-4">
        <LayoutPicker />
      </div>
    </div>
  )
}

import { useStore } from '@nanostores/react'
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useRef,
  useState,
  type ReactElement
} from 'react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { formatCombo } from '@/lib/keybinds/combo'
import { startPointerDrag } from '@/lib/pointer-drag'
import { $bindings, bindingsFor } from '@/store/keybinds'
import { $layoutEditMode } from '../../edit-mode'
import { resetLayoutTree } from '../store'
import { LayoutPicker } from './layout-picker'

let cachedPalettePosition: { x: number; y: number } | null = null

export function TreeEditBar(): ReactElement | null {
  const { t } = useI18n()
  const isEditModeActive = useStore($layoutEditMode)
  const currentBindings = useStore($bindings)
  const [position, setPosition] = useState(cachedPalettePosition)
  const cardContainerRef = useRef<HTMLDivElement>(null)
  const activeToggleCombo = bindingsFor('layout.editMode', currentBindings)[0]

  const initiateDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return
    }

    const card = cardContainerRef.current
    const parentContainer = card?.parentElement
    if (!card || !parentContainer) {
      return
    }

    event.preventDefault()

    const initialRect = card.getBoundingClientRect()
    const deltaX = event.clientX - initialRect.x
    const deltaY = event.clientY - initialRect.y

    const handlePointerMove = (moveEv: PointerEvent) => {
      const containerBounds = parentContainer.getBoundingClientRect()
      const calculatedPosition = {
        x: Math.max(
          4,
          Math.min(
            containerBounds.width - initialRect.width - 4,
            moveEv.clientX - containerBounds.x - deltaX
          )
        ),
        y: Math.max(
          4,
          Math.min(
            containerBounds.height - 40,
            moveEv.clientY - containerBounds.y - deltaY
          )
        )
      }

      cachedPalettePosition = calculatedPosition
      setPosition(calculatedPosition)
    }

    startPointerDrag(handlePointerMove)
  }, [])

  if (!isEditModeActive) {
    return null
  }

  const containerStyle = position
    ? { left: position.x, top: position.y }
    : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }

  return (
    <div
      ref={cardContainerRef}
      style={containerStyle}
      className="absolute z-50 flex w-[26rem] max-w-[calc(100%-2rem)] flex-col rounded-2xl border border-white/10 bg-background/80 text-popover-foreground shadow-2xl backdrop-blur-xl select-none [-webkit-app-region:no-drag]"
    >
      <header
        onPointerDown={initiateDrag}
        className="flex shrink-0 cursor-grab items-start justify-between gap-3 px-4 pb-2 pt-3 active:cursor-grabbing"
      >
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            {t.zones.editTitle}
          </h2>
          <p className="text-xs text-muted-foreground/80">
            {t.zones.editHint}{' '}
            {activeToggleCombo && (
              <kbd className="rounded border border-white/10 bg-foreground/5 px-1 font-mono text-[10px]">
                {formatCombo(activeToggleCombo)}
              </kbd>
            )}
          </p>
        </div>
        <div
          className="flex shrink-0 items-center gap-1.5"
          onPointerDown={e => e.stopPropagation()}
        >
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

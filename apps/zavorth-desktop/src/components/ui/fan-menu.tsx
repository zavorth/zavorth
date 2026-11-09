import {
  type CSSProperties,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import { createPortal } from 'react-dom'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type FanDirection = 'arc' | 'horizontal' | 'vertical'

export interface FanMenuItem {
  active?: boolean
  disabled?: boolean
  icon: ReactNode
  id: string
  label: string
  onSelect: () => void
}

export interface FanMenuProps {
  direction?: FanDirection
  gap?: number
  hint?: boolean
  hub: FanMenuItem & { className?: string }
  items: readonly FanMenuItem[]
  label: string
  tipAnchor?: 'bottom' | 'left' | 'right' | 'top'
}

interface Point {
  x: number
  y: number
}

const ARC_MAX_SPAN_DEG = 150
const OPEN_MS = 240
const CLOSE_MS = 140
const STAGGER_MS = 25
const HIDE_DELAY_MS = 180
const SPRING_EASING = 'cubic-bezier(0.34, 1.56, 0.64, 1)'

export function fanOffsets(direction: FanDirection, count: number, step: number): Point[] {
  const result: Point[] = []

  if (direction === 'vertical') {
    for (let i = 0; i < count; i++) {
      result.push({ x: 0, y: -(i + 1) * step })
    }
    return result
  }

  if (direction === 'horizontal') {
    const leftCount = Math.floor(count / 2)
    for (let i = 0; i < count; i++) {
      result.push({
        x: i < leftCount ? -(leftCount - i) * step : (i - leftCount + 1) * step,
        y: 0
      })
    }
    return result
  }

  if (count === 1) {
    return [{ x: 0, y: -step }]
  }

  let radius = step * 1.15
  let angularDelta = 2 * Math.asin(Math.min(1, step / (2 * radius)))
  const maxSpanRad = (ARC_MAX_SPAN_DEG * Math.PI) / 180

  if (angularDelta * (count - 1) > maxSpanRad) {
    angularDelta = maxSpanRad / (count - 1)
    radius = step / (2 * Math.sin(angularDelta / 2))
  }

  const startAngle = Math.PI / 2 + (angularDelta * (count - 1)) / 2

  for (let i = 0; i < count; i++) {
    const angle = startAngle - i * angularDelta
    result.push({ x: Math.cos(angle) * radius, y: -Math.sin(angle) * radius })
  }

  return result
}

const areRectsEqual = (first: DOMRect | null, second: DOMRect) =>
  first !== null &&
  first.left === second.left &&
  first.top === second.top &&
  first.width === second.width &&
  first.height === second.height

const OPEN_HUB_TIP_SIDE = { arc: 'bottom', horizontal: 'top', vertical: 'left' } as const

function resolveFanTipSide(direction: FanDirection, offset: Point): NonNullable<FanMenuProps['tipAnchor']> {
  if (direction === 'vertical') {
    return 'left'
  }
  if (direction === 'horizontal' || Math.abs(offset.x) < Math.abs(offset.y)) {
    return 'top'
  }
  return offset.x < 0 ? 'left' : 'right'
}

export function FanMenu({
  direction = 'vertical',
  gap = 4,
  hint = true,
  hub,
  items,
  label,
  tipAnchor
}: FanMenuProps) {
  const anchorElementRef = useRef<HTMLSpanElement | null>(null)
  const [boundingGeometry, setBoundingGeometry] = useState<DOMRect | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const dismissTimer = useRef<number | undefined>(undefined)
  const unmountTimer = useRef<number | undefined>(undefined)

  const clearPendingTimers = useCallback(() => {
    window.clearTimeout(dismissTimer.current)
    window.clearTimeout(unmountTimer.current)
    dismissTimer.current = undefined
  }, [])

  const updateMeasurement = useCallback(() => {
    const el = anchorElementRef.current
    if (el) {
      const nextRect = el.getBoundingClientRect()
      setBoundingGeometry(current => (areRectsEqual(current, nextRect) ? current : nextRect))
    }
  }, [])

  const openFan = useCallback(() => {
    clearPendingTimers()
    updateMeasurement()
    setIsOpen(true)
  }, [clearPendingTimers, updateMeasurement])

  const closeFan = useCallback(() => {
    clearPendingTimers()
    setIsOpen(false)
    unmountTimer.current = window.setTimeout(
      () => setBoundingGeometry(null),
      CLOSE_MS + STAGGER_MS * items.length
    )
  }, [clearPendingTimers, items.length])

  const scheduleClose = useCallback(() => {
    window.clearTimeout(dismissTimer.current)
    dismissTimer.current = window.setTimeout(closeFan, HIDE_DELAY_MS)
  }, [closeFan])

  const maintainOpenState = useCallback(() => {
    window.clearTimeout(dismissTimer.current)
    dismissTimer.current = undefined
  }, [])

  useEffect(() => clearPendingTimers, [clearPendingTimers])

  const isAnchored = boundingGeometry !== null

  useEffect(() => {
    if (!isAnchored) {
      return
    }

    window.addEventListener('scroll', updateMeasurement, true)
    window.addEventListener('resize', updateMeasurement)

    return () => {
      window.removeEventListener('scroll', updateMeasurement, true)
      window.removeEventListener('resize', updateMeasurement)
    }
  }, [isAnchored, updateMeasurement])

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const onPointerMove = (event: PointerEvent) => {
      const targetElement = event.target instanceof Element ? event.target : null
      const isTargetInside =
        targetElement !== null &&
        (anchorElementRef.current?.contains(targetElement) === true ||
          targetElement.closest('[data-slot="fan-menu"]') !== null)

      if (isTargetInside) {
        maintainOpenState()
      } else if (dismissTimer.current === undefined) {
        scheduleClose()
      }
    }

    document.addEventListener('pointermove', onPointerMove, true)
    return () => document.removeEventListener('pointermove', onPointerMove, true)
  }, [isOpen, maintainOpenState, scheduleClose])

  const handleBlur = (event: React.FocusEvent<HTMLElement>, onLeave: () => void) => {
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
      onLeave()
    }
  }

  return (
    <>
      <span
        className="relative inline-flex shrink-0"
        data-slot="fan-menu-anchor"
        onBlur={event => handleBlur(event, scheduleClose)}
        onFocus={openFan}
        onPointerEnter={openFan}
        onPointerLeave={scheduleClose}
        ref={anchorElementRef}
      >
        <Tip label={hub.label} side={tipAnchor ?? (isOpen ? OPEN_HUB_TIP_SIDE[direction] : 'top')}>
          <Button
            aria-expanded={isOpen}
            aria-haspopup="true"
            aria-label={hub.label}
            aria-pressed={hub.active}
            className={hub.className}
            disabled={hub.disabled}
            onClick={hub.onSelect}
            size="icon"
            type="button"
            variant="ghost"
          >
            {hub.icon}
          </Button>
        </Tip>
        {hint ? (
          <Codicon
            className={cn(
              'pointer-events-none absolute -top-px right-0 text-muted-foreground/60 transition-opacity duration-100',
              isOpen && 'opacity-0'
            )}
            name="chevron-up"
            size="0.5rem"
          />
        ) : null}
      </span>
      {boundingGeometry
        ? createPortal(
            <FanCluster
              direction={direction}
              items={items}
              label={label}
              onClose={closeFan}
              onPointerEnter={maintainOpenState}
              onPointerLeave={scheduleClose}
              open={isOpen}
              rect={boundingGeometry}
              step={boundingGeometry.width + gap}
              tipAnchor={tipAnchor}
            />,
            document.body
          )
        : null}
    </>
  )
}

function calculateDiscStyle(target: Point, index: number, isEntered: boolean): CSSProperties {
  const fraction = isEntered ? 1 : 0.5
  const delayMs = index * STAGGER_MS

  return {
    opacity: isEntered ? 1 : 0,
    scale: isEntered ? '1' : '0.5',
    transition: isEntered
      ? `translate ${OPEN_MS}ms ${SPRING_EASING} ${delayMs}ms, scale ${OPEN_MS}ms ${SPRING_EASING} ${delayMs}ms, opacity 80ms ease-out ${delayMs}ms`
      : `translate ${CLOSE_MS}ms ease-in, scale ${CLOSE_MS}ms ease-in, opacity ${CLOSE_MS}ms ease-in`,
    translate: `${(target.x * fraction).toFixed(2)}px ${(target.y * fraction).toFixed(2)}px`
  }
}

const FanCluster = memo(function FanCluster({
  direction,
  items,
  label,
  onClose,
  onPointerEnter,
  onPointerLeave,
  open,
  rect,
  step,
  tipAnchor
}: {
  direction: FanDirection
  items: readonly FanMenuItem[]
  label: string
  onClose: () => void
  onPointerEnter: () => void
  onPointerLeave: () => void
  open: boolean
  rect: DOMRect
  step: number
  tipAnchor: FanMenuProps['tipAnchor']
}) {
  const clusterRootRef = useRef<HTMLDivElement | null>(null)
  const [isTransitionActive, setIsTransitionActive] = useState(false)

  useLayoutEffect(() => {
    if (open) {
      void clusterRootRef.current?.offsetWidth
    }
    setIsTransitionActive(open)
  }, [open])

  const offsets = fanOffsets(direction, items.length, step)

  return (
    <div
      aria-label={label}
      className="pointer-events-none fixed z-(--z-over-modal)"
      data-direction={direction}
      data-slot="fan-menu"
      data-state={isTransitionActive ? 'open' : 'closed'}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
      ref={clusterRootRef}
      role="group"
      style={{ height: rect.height, left: rect.left, top: rect.top, width: rect.width }}
    >
      {items.map((item, index) => (
        <Tip key={item.id} label={item.label} side={tipAnchor ?? resolveFanTipSide(direction, offsets[index])}>
          <Button
            aria-label={item.label}
            aria-pressed={item.active}
            className={cn(
              'absolute inset-0 rounded-full shadow-lg border border-white/10 backdrop-blur-xl',
              isTransitionActive ? 'pointer-events-auto' : 'pointer-events-none'
            )}
            disabled={item.disabled}
            onClick={item.onSelect}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            size="inline"
            style={calculateDiscStyle(offsets[index], index, isTransitionActive)}
            type="button"
            variant={item.active ? 'default' : 'floating'}
          >
            {item.icon}
          </Button>
        </Tip>
      ))}
    </div>
  )
})

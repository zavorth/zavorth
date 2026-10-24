/**
 * Zavorth Radial Fan Menu Component.
 * Hover/focus-triggered outward radial cluster of action discs with smooth overshoot physics.
 */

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
import * as React from 'react'
import { createPortal } from 'react-dom'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type FanDirection = 'horizontal' | 'vertical' | 'arc'

export interface FanMenuItem {
  id: string
  icon: ReactNode
  label: string
  active?: boolean
  disabled?: boolean
  onSelect: () => void
}

export interface FanMenuProps {
  hub: FanMenuItem & { className?: string }
  items: readonly FanMenuItem[]
  direction?: FanDirection
  label: string
  gap?: number
  tipAnchor?: 'top' | 'left' | 'right' | 'bottom'
  hint?: boolean
}

interface Point2D {
  x: number
  y: number
}

const POP_BEZIER = 'cubic-bezier(0.2, 1.25, 0.4, 1)'
const OPEN_DURATION_MS = 160
const CLOSE_DURATION_MS = 100
const STAGGER_STEP_MS = 20
const HIDE_GRACE_MS = 150
const ARC_LIMIT_DEGREES = 150

export function fanOffsets(direction: FanDirection, count: number, stepDistance: number): Point2D[] {
  const resultOffsets: Point2D[] = []

  if (direction === 'vertical') {
    for (let i = 0; i < count; i++) {
      resultOffsets.push({ x: 0, y: -(i + 1) * stepDistance })
    }
    return resultOffsets
  }

  if (direction === 'horizontal') {
    const splitIndex = Math.floor(count / 2)
    for (let i = 0; i < count; i++) {
      resultOffsets.push({
        x: i < splitIndex ? -(splitIndex - i) * stepDistance : (i - splitIndex + 1) * stepDistance,
        y: 0
      })
    }
    return resultOffsets
  }

  if (count === 1) {
    return [{ x: 0, y: -stepDistance }]
  }

  let arcRadius = stepDistance * 1.15
  let angularSpan = 2 * Math.asin(Math.min(1, stepDistance / (2 * arcRadius)))
  const maxArcRads = (ARC_LIMIT_DEGREES * Math.PI) / 180

  if (angularSpan * (count - 1) > maxArcRads) {
    angularSpan = maxArcRads / (count - 1)
    arcRadius = stepDistance / (2 * Math.sin(angularSpan / 2))
  }

  const initialAngle = Math.PI / 2 + (angularSpan * (count - 1)) / 2

  for (let i = 0; i < count; i++) {
    const angle = initialAngle - i * angularSpan
    resultOffsets.push({ x: Math.cos(angle) * arcRadius, y: -Math.sin(angle) * arcRadius })
  }

  return resultOffsets
}

function areRectsEqual(first: DOMRect | null, second: DOMRect): boolean {
  if (first === null) return false
  return (
    first.left === second.left &&
    first.top === second.top &&
    first.width === second.width &&
    first.height === second.height
  )
}

const HUB_TIP_DIRECTIONS = { vertical: 'left', horizontal: 'top', arc: 'bottom' } as const

function resolveTipAnchor(direction: FanDirection, point: Point2D): NonNullable<FanMenuProps['tipAnchor']> {
  if (direction === 'vertical') return 'left'
  if (direction === 'horizontal' || Math.abs(point.x) < Math.abs(point.y)) return 'top'
  return point.x < 0 ? 'left' : 'right'
}

export function FanMenu({
  direction = 'vertical',
  gap = 4,
  hint = true,
  hub,
  items,
  label,
  tipAnchor
}: FanMenuProps): React.JSX.Element {
  const hubAnchorRef = useRef<HTMLSpanElement | null>(null)
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const hideTimerRef = useRef<number | undefined>(undefined)
  const cleanupTimerRef = useRef<number | undefined>(undefined)

  const stopActiveTimers = useCallback(() => {
    window.clearTimeout(hideTimerRef.current)
    window.clearTimeout(cleanupTimerRef.current)
    hideTimerRef.current = undefined
  }, [])

  const measureAnchor = useCallback(() => {
    const element = hubAnchorRef.current
    if (element) {
      const freshRect = element.getBoundingClientRect()
      setAnchorRect(current => (areRectsEqual(current, freshRect) ? current : freshRect))
    }
  }, [])

  const triggerOpen = useCallback(() => {
    stopActiveTimers()
    measureAnchor()
    setIsMenuOpen(true)
  }, [stopActiveTimers, measureAnchor])

  const triggerClose = useCallback(() => {
    stopActiveTimers()
    setIsMenuOpen(false)
    cleanupTimerRef.current = window.setTimeout(
      () => setAnchorRect(null),
      CLOSE_DURATION_MS + STAGGER_STEP_MS * items.length
    )
  }, [stopActiveTimers, items.length])

  const scheduleClose = useCallback(() => {
    window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = window.setTimeout(triggerClose, HIDE_GRACE_MS)
  }, [triggerClose])

  const cancelPendingClose = useCallback(() => {
    window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = undefined
  }, [])

  useEffect(() => stopActiveTimers, [stopActiveTimers])

  const hasAnchor = anchorRect !== null
  useEffect(() => {
    if (!hasAnchor) return

    window.addEventListener('scroll', measureAnchor, true)
    window.addEventListener('resize', measureAnchor)

    return () => {
      window.removeEventListener('scroll', measureAnchor, true)
      window.removeEventListener('resize', measureAnchor)
    }
  }, [hasAnchor, measureAnchor])

  useEffect(() => {
    if (!isMenuOpen) return

    const handlePointerMove = (evt: PointerEvent) => {
      const eventTarget = evt.target instanceof Element ? evt.target : null
      const isOverMenu =
        eventTarget !== null &&
        (hubAnchorRef.current?.contains(eventTarget) === true ||
          eventTarget.closest('[data-slot="fan-menu"]') !== null)

      if (isOverMenu) {
        cancelPendingClose()
      } else if (hideTimerRef.current === undefined) {
        scheduleClose()
      }
    }

    document.addEventListener('pointermove', handlePointerMove, true)
    return () => document.removeEventListener('pointermove', handlePointerMove, true)
  }, [isMenuOpen, cancelPendingClose, scheduleClose])

  return (
    <>
      <span
        ref={hubAnchorRef}
        data-slot="fan-menu-anchor"
        className="relative inline-flex shrink-0"
        onBlur={evt => {
          if (!(evt.relatedTarget instanceof Node && evt.currentTarget.contains(evt.relatedTarget))) {
            scheduleClose()
          }
        }}
        onFocus={triggerOpen}
        onPointerEnter={triggerOpen}
        onPointerLeave={scheduleClose}
      >
        <Tip label={hub.label} side={tipAnchor ?? (isMenuOpen ? HUB_TIP_DIRECTIONS[direction] : 'top')}>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-haspopup="true"
            aria-expanded={isMenuOpen}
            aria-label={hub.label}
            aria-pressed={hub.active}
            className={hub.className}
            disabled={hub.disabled}
            onClick={hub.onSelect}
          >
            {hub.icon}
          </Button>
        </Tip>
        {hint ? (
          <Codicon
            name="chevron-up"
            size="0.5rem"
            className={cn(
              'pointer-events-none absolute -top-px right-0 text-(--ui-text-quaternary) transition-opacity duration-100',
              isMenuOpen && 'opacity-0'
            )}
          />
        ) : null}
      </span>
      {anchorRect
        ? createPortal(
            <FanClusterView
              direction={direction}
              items={items}
              label={label}
              onClose={triggerClose}
              onPointerEnter={cancelPendingClose}
              onPointerLeave={scheduleClose}
              open={isMenuOpen}
              rect={anchorRect}
              stepDistance={anchorRect.width + gap}
              tipAnchor={tipAnchor}
            />,
            document.body
          )
        : null}
    </>
  )
}

function calculateDiscStyle(targetPos: Point2D, discIndex: number, isExpanded: boolean): CSSProperties {
  const scaling = isExpanded ? 1 : 0.5
  const animDelay = discIndex * STAGGER_STEP_MS

  return {
    opacity: isExpanded ? 1 : 0,
    scale: isExpanded ? '1' : '0.5',
    translate: `${(targetPos.x * scaling).toFixed(2)}px ${(targetPos.y * scaling).toFixed(2)}px`,
    transition: isExpanded
      ? `translate ${OPEN_DURATION_MS}ms ${POP_BEZIER} ${animDelay}ms, scale ${OPEN_DURATION_MS}ms ${POP_BEZIER} ${animDelay}ms, opacity 80ms ease-out ${animDelay}ms`
      : `translate ${CLOSE_DURATION_MS}ms ease-in, scale ${CLOSE_DURATION_MS}ms ease-in, opacity ${CLOSE_DURATION_MS}ms ease-in`
  }
}

interface FanClusterViewProps {
  direction: FanDirection
  items: readonly FanMenuItem[]
  label: string
  onClose: () => void
  onPointerEnter: () => void
  onPointerLeave: () => void
  open: boolean
  rect: DOMRect
  stepDistance: number
  tipAnchor: FanMenuProps['tipAnchor']
}

const FanClusterView = memo(function FanClusterView({
  direction,
  items,
  label,
  onClose,
  onPointerEnter,
  onPointerLeave,
  open,
  rect,
  stepDistance,
  tipAnchor
}: FanClusterViewProps): React.JSX.Element {
  const clusterRootRef = useRef<HTMLDivElement | null>(null)
  const [isRendered, setIsRendered] = useState(false)

  useLayoutEffect(() => {
    if (open) {
      void clusterRootRef.current?.offsetWidth
    }
    setIsRendered(open)
  }, [open])

  const offsets = fanOffsets(direction, items.length, stepDistance)

  return (
    <div
      ref={clusterRootRef}
      role="group"
      aria-label={label}
      data-slot="fan-menu"
      data-direction={direction}
      data-state={isRendered ? 'open' : 'closed'}
      className="pointer-events-none fixed z-(--z-over-modal)"
      style={{ height: rect.height, left: rect.left, top: rect.top, width: rect.width }}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      {items.map((menuItem, idx) => (
        <Tip key={menuItem.id} label={menuItem.label} side={tipAnchor ?? resolveTipAnchor(direction, offsets[idx])}>
          <Button
            type="button"
            size="inline"
            variant={menuItem.active ? 'default' : 'floating'}
            aria-label={menuItem.label}
            aria-pressed={menuItem.active}
            disabled={menuItem.disabled}
            className={cn(
              'absolute inset-0 rounded-full shadow-md',
              isRendered ? 'pointer-events-auto' : 'pointer-events-none'
            )}
            style={calculateDiscStyle(offsets[idx], idx, isRendered)}
            onClick={menuItem.onSelect}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
          >
            {menuItem.icon}
          </Button>
        </Tip>
      ))}
    </div>
  )
})

import './timeline.css'

import { useVirtualizer } from '@tanstack/react-virtual'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { Tip } from '@/components/ui/tooltip'

import { timelineBarWidth, type TimelineEntry } from './timeline-data'

export interface TimelineRailProps {
  activeIndex: number
  entries: TimelineEntry[]
  loadingId: string | null
  onJump: (id: string) => void
}

export function TimelineRail({ activeIndex, entries, loadingId, onJump }: TimelineRailProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const hoverRef = useRef<number | null>(null)
  const pointerYRef = useRef<number | null>(null)
  const animFrameRef = useRef(0)
  const isFocusedRef = useRef(false)
  const pendingFocusIndexRef = useRef<number | null>(null)
  const [pitch, setPitch] = useState(7)

  const virtualizer = useVirtualizer({
    count: entries.length,
    estimateSize: () => pitch,
    getItemKey: index => entries[index].id,
    getScrollElement: () => rootRef.current,
    initialRect: { height: 300, width: 48 },
    overscan: 4
  })

  const items = virtualizer.getVirtualItems()
  const visibleKey = `${items[0]?.index}:${items.at(-1)?.index}`

  useLayoutEffect(() => {
    const element = rootRef.current
    if (!element) {
      return
    }

    const measurePitch = () => {
      const rem = parseFloat(getComputedStyle(element.ownerDocument.documentElement).fontSize)
      if (Number.isFinite(rem) && rem > 0) {
        setPitch(rem * 0.4375)
      }
    }

    const observer = new ResizeObserver(measurePitch)
    observer.observe(element)
    measurePitch()

    return () => observer.disconnect()
  }, [])

  useEffect(() => virtualizer.measure(), [pitch, virtualizer])

  const paintBars = useCallback(() => {
    animFrameRef.current = 0

    for (const bar of rootRef.current?.querySelectorAll<HTMLElement>('[data-slot="timeline-bar"]') ?? []) {
      const width =
        pointerYRef.current === null
          ? '0.5rem'
          : `${Number(timelineBarWidth(Number(bar.dataset.index), activeIndex, hoverRef.current).toFixed(4))}rem`

      if (bar.style.width !== width) {
        bar.style.width = width
      }
    }
  }, [activeIndex])

  const schedulePaint = useCallback(() => {
    if (!animFrameRef.current) {
      animFrameRef.current = requestAnimationFrame(paintBars)
    }
  }, [paintBars])

  useLayoutEffect(() => {
    paintBars()

    if (pendingFocusIndexRef.current !== null) {
      const button = rootRef.current?.querySelector<HTMLButtonElement>(
        `[data-timeline-index="${pendingFocusIndexRef.current}"]`
      )
      if (button) {
        button.focus({ preventScroll: true })
        pendingFocusIndexRef.current = null
      }
    }

    return () => {
      cancelAnimationFrame(animFrameRef.current)
      animFrameRef.current = 0
    }
  }, [paintBars, visibleKey])

  useEffect(() => {
    if (hoverRef.current === null && !isFocusedRef.current) {
      virtualizer.scrollToIndex(activeIndex, { align: 'auto' })
    }
  }, [activeIndex, virtualizer])

  const updatePointerState = useCallback(() => {
    const scroller = rootRef.current
    if (!scroller || pointerYRef.current === null) {
      return
    }

    const y = pointerYRef.current - scroller.getBoundingClientRect().top + scroller.scrollTop
    hoverRef.current = Math.max(0, Math.min(entries.length - 1, y / pitch - 0.5))
    schedulePaint()
  }, [entries.length, pitch, schedulePaint])

  return (
    <div
      className="thread-timeline-ticks"
      data-slot="thread-timeline-ticks"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          isFocusedRef.current = false
          hoverRef.current = null
          schedulePaint()
        }
      }}
      onKeyDown={event => {
        const index = Number(
          (event.target as HTMLElement).closest<HTMLElement>('[data-timeline-index]')?.dataset.timelineIndex
        )

        const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: entries.length - 1 }[event.key]
        if (next === undefined || !Number.isFinite(next)) {
          return
        }

        event.preventDefault()
        pendingFocusIndexRef.current = Math.max(0, Math.min(entries.length - 1, next))
        virtualizer.scrollToIndex(pendingFocusIndexRef.current, { align: 'auto' })
        rootRef.current
          ?.querySelector<HTMLButtonElement>(`[data-timeline-index="${pendingFocusIndexRef.current}"]`)
          ?.focus({ preventScroll: true })
      }}
      onPointerLeave={() => {
        pointerYRef.current = null
        hoverRef.current = null
        schedulePaint()
      }}
      onPointerMove={event => {
        pointerYRef.current = event.clientY
        updatePointerState()
      }}
      onScroll={updatePointerState}
      ref={rootRef}
    >
      <div className="thread-timeline-track" style={{ height: virtualizer.getTotalSize() }}>
        {items.map(item => {
          const entry = entries[item.index]

          return (
            <Tip
              key={entry.id}
              label={entry.preview}
              placement="right-rail"
              sideOffset={8}
              style={{ textAlign: 'right' }}
            >
              <button
                aria-busy={loadingId === entry.id || undefined}
                aria-current={item.index === activeIndex ? 'location' : undefined}
                aria-label={entry.preview}
                className="thread-timeline-tick"
                data-timeline-id={entry.id}
                data-timeline-index={item.index}
                onClick={() => onJump(entry.id)}
                onFocus={() => {
                  isFocusedRef.current = true
                  hoverRef.current = item.index
                  schedulePaint()
                }}
                style={{ top: item.start, height: pitch }}
                type="button"
              >
                <span aria-hidden data-index={item.index} data-slot="timeline-bar" />
              </button>
            </Tip>
          )
        })}
      </div>
    </div>
  )
}

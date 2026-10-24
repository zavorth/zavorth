import { memo, useCallback, useEffect, useMemo, useRef, type CSSProperties, type PointerEvent, type ReactElement } from 'react'

import { Codicon } from '@/components/ui/codicon'

import type { TimeAxis } from './time-axis'

interface TimelineProps {
  axis: TimeAxis
  memoryColor?: string
  onScrub: (reveal: number) => void
  onTogglePlay: () => void
  playing: boolean
  revealStore: RevealSignal
  ringStops?: number[]
}

interface RevealSignal {
  get: () => number
  subscribe: (listener: (value: number) => void) => () => void
}

interface Star {
  delay: number
  duration: number
  kind: 'memory' | 'skill'
  leftPct: number
  opacity: number
  size: number
  topPct: number
}

const ACTIVE_MARKER_CLASS = 'opacity-100'
const INACTIVE_MARKER_CLASS = 'opacity-30'
const MAX_STARS_PER_BUCKET = 7

function createDeterministicRng(seedValue: number): () => number {
  let seed = seedValue >>> 0

  return () => {
    seed += 0x6d2b79f5
    let temp = seed
    temp = Math.imul(temp ^ (temp >>> 15), temp | 1)
    temp ^= temp + Math.imul(temp ^ (temp >>> 7), temp | 61)
    return ((temp ^ (temp >>> 14)) >>> 0) / 4294967296
  }
}

function buildStars(axis: TimeAxis): Star[] {
  const bucketCount = Math.max(1, axis.buckets.length)
  const starCollection: Star[] = []

  axis.buckets.forEach((bucket, bucketIdx) => {
    if (bucket.total === 0) {
      return
    }

    const intensity = axis.maxTotal > 0 ? bucket.total / axis.maxTotal : 0
    const starCount = Math.max(1, Math.round(Math.sqrt(intensity) * MAX_STARS_PER_BUCKET))
    const skillCount = Math.round((bucket.skill / bucket.total) * starCount)
    const random = createDeterministicRng(bucketIdx * 9973 + 7)
    const slotWidth = 1 / bucketCount
    const centerOffset = (bucketIdx + 0.5) / bucketCount

    for (let starIndex = 0; starIndex < starCount; starIndex++) {
      const horizontalJitter = (random() - 0.5) * slotWidth * 0.9
      const verticalBias = (random() + random()) / 2

      starCollection.push({
        delay: random() * 3,
        duration: 2.4 + random() * 2.6,
        kind: starIndex < skillCount ? 'skill' : 'memory',
        leftPct: Math.max(0, Math.min(1, centerOffset + horizontalJitter)) * 100,
        opacity: 0.5 + random() * 0.5,
        size: 2 + Math.round(random() * random() * 2.2),
        topPct: 12 + verticalBias * 76
      })
    }
  })

  return starCollection
}

export const Timeline = memo(function Timeline({
  axis,
  memoryColor = 'var(--theme-secondary)',
  onScrub,
  onTogglePlay,
  playing,
  revealStore,
  ringStops = []
}: TimelineProps): ReactElement {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const isDraggingRef = useRef(false)
  const markerRefs = useRef<HTMLDivElement[]>([])

  const starList = useMemo(() => buildStars(axis), [axis])

  const syncRevealState = useCallback(
    (targetValue: number) => {
      const normalizedReveal = Math.max(0, Math.min(1, targetValue))
      const trackElement = trackRef.current

      if (trackElement) {
        trackElement.style.setProperty('--starmap-reveal', String(normalizedReveal))
        trackElement.setAttribute('aria-valuenow', String(Math.round(normalizedReveal * 100)))
      }

      ringStops.forEach((stopPosition, stopIdx) => {
        const markerElement = markerRefs.current[stopIdx]
        if (!markerElement) {
          return
        }

        const isStopReached = stopPosition <= normalizedReveal
        markerElement.classList.toggle(ACTIVE_MARKER_CLASS, isStopReached)
        markerElement.classList.toggle(INACTIVE_MARKER_CLASS, !isStopReached)
      })
    },
    [ringStops]
  )

  useEffect(() => revealStore.subscribe(syncRevealState), [revealStore, syncRevealState])

  useEffect(() => {
    markerRefs.current.length = ringStops.length
    syncRevealState(revealStore.get())
  }, [revealStore, ringStops.length, syncRevealState])

  const calculateRatioAtClientX = (clientX: number): number => {
    const trackBoundingRect = trackRef.current?.getBoundingClientRect()
    if (!trackBoundingRect || trackBoundingRect.width === 0) {
      return revealStore.get()
    }
    return Math.max(0, Math.min(1, (clientX - trackBoundingRect.left) / trackBoundingRect.width))
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    onScrub(calculateRatioAtClientX(event.clientX))
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) {
      onScrub(calculateRatioAtClientX(event.clientX))
    }
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = false
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const resolveStarColor = (starKind: Star['kind']) =>
    starKind === 'skill' ? 'var(--theme-primary)' : memoryColor

  return (
    <div className="pointer-events-auto flex w-[28rem] max-w-full items-center gap-3 [-webkit-app-region:no-drag]">
      <style>{'@keyframes starmap-twinkle{0%,100%{opacity:var(--o,1)}50%{opacity:calc(var(--o,1) * 0.35)}}'}</style>

      <button
        aria-label={playing ? 'Pause' : 'Play timeline'}
        className="flex size-5 shrink-0 items-center justify-center text-foreground/75 transition-colors hover:text-foreground"
        onClick={onTogglePlay}
        type="button"
      >
        <Codicon name={playing ? 'debug-pause' : 'triangle-right'} size={playing ? '0.8rem' : '0.95rem'} />
      </button>

      <div
        aria-label="Timeline scrubber"
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={Math.round(revealStore.get() * 100)}
        className="relative h-7 min-w-0 flex-1 cursor-pointer select-none touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        ref={trackRef}
        role="slider"
        style={{ '--starmap-reveal': revealStore.get() } as CSSProperties}
        tabIndex={0}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-dashed border-foreground/5"
        />

        <div aria-hidden className="absolute inset-0">
          {starList.map((star, starIdx) => (
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
              key={starIdx}
              style={{
                backgroundColor: resolveStarColor(star.kind),
                height: star.size,
                left: `${star.leftPct}%`,
                opacity: 0.22,
                top: `${star.topPct}%`,
                width: star.size
              }}
            />
          ))}
        </div>

        <div
          aria-hidden
          className="absolute inset-0"
          style={{ clipPath: 'inset(0 calc((1 - var(--starmap-reveal, 1)) * 100%) 0 0)' }}
        >
          {starList.map((star, starIdx) => {
            const starColor = resolveStarColor(star.kind)

            return (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
                key={starIdx}
                style={
                  {
                    '--o': star.opacity,
                    animation: `starmap-twinkle ${star.duration}s ease-in-out ${star.delay}s infinite`,
                    backgroundColor: starColor,
                    height: star.size,
                    left: `${star.leftPct}%`,
                    opacity: star.opacity,
                    top: `${star.topPct}%`,
                    width: star.size
                  } as CSSProperties
                }
              />
            )
          })}
        </div>

        <div aria-hidden className="absolute inset-0">
          {ringStops.map((stopRatio, stopIdx) => (
            <div
              className={`pointer-events-none absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--theme-primary)] ${INACTIVE_MARKER_CLASS}`}
              key={stopIdx}
              ref={element => {
                if (element) {
                  markerRefs.current[stopIdx] = element
                }
              }}
              style={{ left: `${stopRatio * 100}%` }}
            />
          ))}
        </div>

        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground"
          style={{ left: 'calc(var(--starmap-reveal, 1) * 100%)' }}
        />
      </div>
    </div>
  )
})

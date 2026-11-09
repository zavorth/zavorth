import type { RefObject, UIEvent } from 'react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'

export interface LineChunk<T> {
  lines: T[]
  start: number
}

export interface TextLineChunk extends LineChunk<string> {
  text: string
}

export interface FixedRowWindowOptions {
  overscanRows: number
  rowPx: number
  rowsPerChunk: number
  totalRows: number
}

export interface FixedRowWindow {
  afterRows: number
  beforeRows: number
  endChunk: number
  onScroll: (event: UIEvent<HTMLDivElement>) => void
  scrollerRef: RefObject<HTMLDivElement | null>
  startChunk: number
}

export function chunkLines<T>(lines: T[], perChunk: number): Array<LineChunk<T>> {
  if (lines.length <= perChunk) {
    return [{ lines, start: 0 }]
  }

  const chunkList: Array<LineChunk<T>> = []
  for (let offset = 0; offset < lines.length; offset += perChunk) {
    chunkList.push({ lines: lines.slice(offset, offset + perChunk), start: offset })
  }

  return chunkList
}

export function chunkTextLines(text: string, perChunk: number): TextLineChunk[] {
  return chunkLines(text.split('\n'), perChunk).map(chunk => ({
    ...chunk,
    text: chunk.lines.join('\n')
  }))
}

type ChunkWindowState = Pick<FixedRowWindow, 'afterRows' | 'beforeRows' | 'endChunk' | 'startChunk'>

export function useFixedRowWindow(options: FixedRowWindowOptions): FixedRowWindow {
  const { overscanRows, rowPx, rowsPerChunk, totalRows } = options
  const scrollerElementRef = useRef<HTMLDivElement | null>(null)
  const scheduledRafId = useRef<number | null>(null)

  const computeWindow = useCallback(
    (node: HTMLDivElement | null): ChunkWindowState => {
      const viewportHeight = node?.clientHeight || 800
      const currentScrollTop = node?.scrollTop ?? 0
      const firstVisibleRow = Math.max(0, Math.floor(currentScrollTop / rowPx) - overscanRows)
      const lastVisibleRow = Math.min(
        totalRows,
        Math.ceil((currentScrollTop + viewportHeight) / rowPx) + overscanRows
      )

      const startChunk = Math.floor(firstVisibleRow / rowsPerChunk)
      const endChunk = Math.max(
        startChunk,
        Math.floor(Math.max(firstVisibleRow, lastVisibleRow - 1) / rowsPerChunk)
      )

      return {
        afterRows: Math.max(0, totalRows - Math.min(totalRows, (endChunk + 1) * rowsPerChunk)),
        beforeRows: Math.min(totalRows, startChunk * rowsPerChunk),
        endChunk,
        startChunk
      }
    },
    [overscanRows, rowPx, rowsPerChunk, totalRows]
  )

  const [activeWindow, setActiveWindow] = useState<ChunkWindowState>(() => computeWindow(null))

  const synchronizeScrollWindow = useCallback(
    (node: HTMLDivElement | null = scrollerElementRef.current) => {
      if (!node) {
        return
      }

      const calculatedNext = computeWindow(node)

      setActiveWindow(previous =>
        previous.startChunk === calculatedNext.startChunk &&
        previous.endChunk === calculatedNext.endChunk &&
        previous.beforeRows === calculatedNext.beforeRows &&
        previous.afterRows === calculatedNext.afterRows
          ? previous
          : calculatedNext
      )
    },
    [computeWindow]
  )

  const cancelPendingAnimation = useCallback(() => {
    if (scheduledRafId.current !== null) {
      cancelAnimationFrame(scheduledRafId.current)
      scheduledRafId.current = null
    }
  }, [])

  const handleScrollEvent = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      const scrollNode = event.currentTarget
      cancelPendingAnimation()
      scheduledRafId.current = requestAnimationFrame(() => {
        scheduledRafId.current = null
        synchronizeScrollWindow(scrollNode)
      })
    },
    [cancelPendingAnimation, synchronizeScrollWindow]
  )

  useLayoutEffect(() => {
    const activeNode = scrollerElementRef.current
    if (!activeNode) {
      return
    }

    synchronizeScrollWindow(activeNode)

    if (typeof ResizeObserver === 'undefined') {
      return cancelPendingAnimation
    }

    const observer = new ResizeObserver(() => {
      synchronizeScrollWindow(activeNode)
    })

    observer.observe(activeNode)

    return () => {
      observer.disconnect()
      cancelPendingAnimation()
    }
  }, [cancelPendingAnimation, synchronizeScrollWindow])

  return {
    ...activeWindow,
    onScroll: handleScrollEvent,
    scrollerRef: scrollerElementRef
  }
}

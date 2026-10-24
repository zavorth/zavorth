import {
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  useState
} from 'react'

import { clearTableWidths, markdownTableKey, readTableWidths, writeTableWidths } from '@/lib/markdown-table-widths'
import { cn } from '@/lib/utils'

const MIN_COLUMN_PX = 48

const areWidthsEqual = (left: null | number[], right: null | number[]) =>
  left === right || (!!left && !!right && left.length === right.length && left.every((v, i) => v === right[i]))

export function ResizableMarkdownTable({ children, className, ...props }: ComponentProps<'table'>) {
  const tableElementRef = useRef<HTMLTableElement>(null)
  const currentKeyRef = useRef<null | string>(null)
  const isDraggingRef = useRef(false)
  const [columnWidths, setColumnWidths] = useState<null | number[]>(null)

  useLayoutEffect(() => {
    const cells = tableElementRef.current?.tHead?.rows[0]?.cells
    if (!cells || cells.length < 2) {
      currentKeyRef.current = null
      return
    }

    const key = markdownTableKey(Array.from(cells, cell => cell.textContent?.trim() ?? ''))
    currentKeyRef.current = key

    if (isDraggingRef.current) {
      return
    }

    const stored = readTableWidths(key, cells.length)
    setColumnWidths(current => (areWidthsEqual(current, stored) ? current : stored))
  }, [children])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLTableElement>) => {
    const handle = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-md-col-handle]')
    const table = tableElementRef.current

    if (!handle || !table || event.button !== 0) {
      return
    }

    const cells = Array.from(table.tHead?.rows[0]?.cells ?? [])
    const index = cells.indexOf(handle.closest('th') as HTMLTableCellElement)
    const tableWidth = table.getBoundingClientRect().width

    if (index < 0 || index >= cells.length - 1 || tableWidth <= 0) {
      return
    }

    event.preventDefault()
    handle.setPointerCapture(event.pointerId)
    handle.dataset.mdColActive = 'true'
    isDraggingRef.current = true

    const start = cells.map(cell => (cell.getBoundingClientRect().width / tableWidth) * 100)
    const pair = start[index] + start[index + 1]
    const min = Math.min((MIN_COLUMN_PX / tableWidth) * 100, pair / 2)
    const rtl = getComputedStyle(table).direction === 'rtl'
    const startX = event.clientX
    let next = start

    const onMove = (move: PointerEvent) => {
      const delta = ((rtl ? startX - move.clientX : move.clientX - startX) / tableWidth) * 100
      const leading = Math.min(Math.max(start[index] + delta, min), pair - min)

      next = start.map((value, at) => (at === index ? leading : at === index + 1 ? pair - leading : value))
      setColumnWidths(next)
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      delete handle.dataset.mdColActive
      isDraggingRef.current = false

      if (currentKeyRef.current && next !== start) {
        writeTableWidths(currentKeyRef.current, next)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }, [])

  const onDoubleClick = useCallback((event: ReactMouseEvent<HTMLTableElement>) => {
    if (!(event.target as HTMLElement | null)?.closest('[data-md-col-handle]')) {
      return
    }

    if (currentKeyRef.current) {
      clearTableWidths(currentKeyRef.current)
    }

    setColumnWidths(null)
  }, [])

  return (
    <div className="aui-md-table my-2 max-w-full overflow-x-auto rounded-[0.375rem] border border-(--ui-stroke-tertiary)">
      <table
        className={cn(
          'm-0 w-full min-w-[18rem] border-collapse text-[0.8125rem] [&_tr]:border-b [&_tr]:border-(--ui-stroke-tertiary) last:[&_tr]:border-0',
          columnWidths && 'table-fixed [&_td]:wrap-anywhere',
          className
        )}
        onDoubleClick={onDoubleClick}
        onPointerDown={onPointerDown}
        ref={tableElementRef}
        {...props}
      >
        {columnWidths && (
          <colgroup>
            {columnWidths.map((width, index) => (
              <col key={index} style={{ width: `${width}%` }} />
            ))}
          </colgroup>
        )}
        {children}
      </table>
    </div>
  )
}

export function ResizableMarkdownTh({ children, className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      className={cn(
        'relative px-2.5 py-1.5 text-left align-middle text-[0.75rem] font-medium text-muted-foreground',
        '[&:last-child_[data-md-col-handle]]:hidden',
        className
      )}
      {...props}
    >
      <span className="block overflow-hidden text-ellipsis whitespace-nowrap">{children}</span>
      <span
        aria-hidden
        className="group/mdcol absolute inset-y-0 -end-1 z-10 w-2 cursor-col-resize select-none"
        data-md-col-handle
      >
        <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-(--ui-stroke-secondary) opacity-0 transition-opacity duration-100 group-hover/mdcol:opacity-100 [[data-md-col-active]_&]:opacity-100" />
      </span>
    </th>
  )
}

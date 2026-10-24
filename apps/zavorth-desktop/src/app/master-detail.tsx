import { useStore } from '@nanostores/react'
import {
  Children,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState
} from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { RowButton } from '@/components/ui/row-button'
import { Switch } from '@/components/ui/switch'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import {
  $paneHeightOverride,
  $paneState,
  $paneWidthOverride,
  setPaneHeightOverride,
  setPaneWidthOverride
} from '@/store/panes'

export function ToolChip({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span
      className="rounded-md bg-(--ui-bg-quinary) px-1.5 py-0.5 font-mono text-[0.65rem] text-(--ui-text-tertiary)"
      title={title}
    >
      {children}
    </span>
  )
}

export const MASTER_DETAIL_WIDE_COLS = 'sm:grid-cols-[minmax(0,var(--md-split,0.75fr))_minmax(0,1fr)]'

const SPLIT_MIN_LEFT_PX = 180
const SPLIT_MIN_RIGHT_PX = 320

export function MasterDetail({
  children,
  pane,
  resizeId,
  split = 'rail'
}: {
  children: ReactNode
  pane?: ReactNode
  resizeId?: string
  split?: 'rail' | 'wide'
}) {
  const containerGridRef = useRef<HTMLDivElement>(null)
  const persistedWidthOverride = useStore($paneWidthOverride(resizeId ?? ''))
  const [isSashDragging, setIsSashDragging] = useState(false)

  const handleStartSplitDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gridElement = containerGridRef.current

    if (!resizeId || !gridElement || event.button !== 0) {
      return
    }

    event.preventDefault()
    const initialClientX = event.clientX
    const initialLeftWidth = (gridElement.children[0] as HTMLElement).getBoundingClientRect().width
    const maxPermittedWidth = Math.max(
      SPLIT_MIN_LEFT_PX,
      gridElement.getBoundingClientRect().width - SPLIT_MIN_RIGHT_PX
    )
    setIsSashDragging(true)

    const handlePointerMove = (moveEvent: globalThis.PointerEvent) => {
      const calculatedWidth = Math.round(
        Math.min(
          maxPermittedWidth,
          Math.max(SPLIT_MIN_LEFT_PX, initialLeftWidth + (moveEvent.clientX - initialClientX))
        )
      )
      setPaneWidthOverride(resizeId, calculatedWidth)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      setIsSashDragging(false)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp, { once: true })
  }

  const [masterColumn, ...detailColumns] = Children.toArray(children)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn(
          'grid min-h-0 flex-1 grid-cols-1',
          split === 'wide' ? MASTER_DETAIL_WIDE_COLS : 'sm:grid-cols-[14rem_minmax(0,1fr)]'
        )}
        ref={containerGridRef}
        style={
          persistedWidthOverride !== undefined
            ? ({ '--md-split': `${persistedWidthOverride}px` } as CSSProperties)
            : undefined
        }
      >
        {resizeId ? (
          <>
            {masterColumn}
            <div className="relative grid min-h-0 min-w-0">
              <div
                className="group/vsash absolute inset-y-0 left-0 z-10 hidden w-1 -translate-x-1/2 cursor-col-resize sm:block"
                onDoubleClick={() => setPaneWidthOverride(resizeId, undefined)}
                onPointerDown={handleStartSplitDrag}
              >
                <div
                  className={cn(
                    'absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors',
                    isSashDragging
                      ? 'bg-(--ui-stroke-secondary)'
                      : 'group-hover/vsash:bg-(--ui-stroke-secondary)'
                  )}
                />
              </div>
              {detailColumns}
            </div>
          </>
        ) : (
          children
        )}
      </div>
      {pane}
    </div>
  )
}

export function ListColumn({ children, header }: { children: ReactNode; header?: ReactNode }) {
  return (
    <aside className="flex min-h-0 flex-col p-2">
      {header}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">{children}</div>
    </aside>
  )
}

export function DetailColumn({
  actionBar,
  children,
  footer
}: {
  actionBar?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <main className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
        <div className="mx-auto max-w-2xl space-y-5 px-5 py-4">{children}</div>
      </div>
      {footer && (
        <div className="mx-auto w-full max-w-2xl shrink-0 px-5 pb-3 pt-1.5 text-right text-[0.65rem] text-muted-foreground/50">
          {footer}
        </div>
      )}
      {actionBar && (
        <footer className="shrink-0 bg-(--ui-chat-surface-background) px-5 py-2.5">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-2">{actionBar}</div>
        </footer>
      )}
    </main>
  )
}

const DETAIL_PANE_DEFAULT_BODY_PX = 288
const DETAIL_PANE_MAX_VH = 0.7
const DETAIL_PANE_COLLAPSED_PX = 4

export const ICON_BUTTON =
  'size-5 cursor-pointer rounded-[4px] text-muted-foreground/70 hover:bg-(--ui-control-active-background) hover:text-foreground'

export function DetailPane({
  actions,
  children,
  defaultCollapsed = false,
  defaultHeight = DETAIL_PANE_DEFAULT_BODY_PX,
  id,
  onClose,
  title
}: {
  actions?: ReactNode
  children: ReactNode
  defaultCollapsed?: boolean
  defaultHeight?: number
  id: string
  onClose?: () => void
  title: ReactNode
}) {
  const { t } = useI18n()
  const paneHeightOverride = useStore($paneHeightOverride(id))

  useEffect(() => {
    if (defaultCollapsed && $paneState(id).get() === undefined) {
      setPaneHeightOverride(id, 0)
    }
  }, [defaultCollapsed, id])

  const effectiveHeight = paneHeightOverride ?? defaultHeight
  const isCollapsed = effectiveHeight <= DETAIL_PANE_COLLAPSED_PX
  const [isVerticalDragging, setIsVerticalDragging] = useState(false)

  const handleStartVerticalDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const initialClientY = event.clientY
    const initialPaneHeight = effectiveHeight
    const maxPermittedHeight = Math.round(window.innerHeight * DETAIL_PANE_MAX_VH)
    setIsVerticalDragging(true)

    const handlePointerMove = (moveEvent: globalThis.PointerEvent) => {
      const calculatedHeight = Math.min(
        maxPermittedHeight,
        Math.max(0, Math.round(initialPaneHeight + (initialClientY - moveEvent.clientY)))
      )
      setPaneHeightOverride(id, calculatedHeight)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      setIsVerticalDragging(false)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp, { once: true })
  }

  return (
    <section className="relative flex shrink-0 flex-col border-t border-(--ui-stroke-tertiary) bg-(--ui-chat-surface-background)">
      <div
        className="group/sash absolute inset-x-0 top-0 z-10 h-1 -translate-y-1/2 cursor-row-resize"
        onDoubleClick={() => setPaneHeightOverride(id, undefined)}
        onPointerDown={handleStartVerticalDrag}
      >
        <div
          className={cn(
            'absolute inset-x-0 top-1/2 h-px -translate-y-1/2 transition-colors',
            isVerticalDragging
              ? 'bg-(--ui-stroke-secondary)'
              : 'group-hover/sash:bg-(--ui-stroke-secondary)'
          )}
        />
      </div>
      <header className="flex h-9 shrink-0 items-center gap-2 px-3">
        <span className="min-w-0 truncate text-xs font-medium text-foreground">{title}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {actions}
          <Tip label={isCollapsed ? t.common.expand : t.common.collapse}>
            <Button
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? t.common.expand : t.common.collapse}
              className={ICON_BUTTON}
              onClick={() => setPaneHeightOverride(id, isCollapsed ? undefined : 0)}
              size="icon"
              variant="ghost"
            >
              <Codicon name={isCollapsed ? 'chevron-up' : 'chevron-down'} size="0.8125rem" />
            </Button>
          </Tip>
          {onClose && (
            <Button aria-label={t.common.close} className={ICON_BUTTON} onClick={onClose} size="icon" variant="ghost">
              <Codicon name="close" size="0.8125rem" />
            </Button>
          )}
        </div>
      </header>
      <div className="min-h-0 overflow-hidden" style={{ height: isCollapsed ? 0 : effectiveHeight }}>
        {children}
      </div>
    </section>
  )
}

export function ListStrip({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-1 flex h-6 shrink-0 items-center justify-between gap-2 pl-2 pr-1">
      <div className="flex min-w-0 items-center gap-1.5">{left}</div>
      <div className="flex shrink-0 items-center gap-1.5">{right}</div>
    </div>
  )
}

export interface ListStripMenuItem {
  disabled?: boolean
  label: string
  onSelect: () => void
}

export interface ListStripMenuToggle {
  checked: boolean
  disabled?: boolean
  label: string
  onToggle: (checked: boolean) => void
}

export function ListStripMenu({
  items = [],
  label,
  toggle
}: {
  items?: ListStripMenuItem[]
  label: string
  toggle?: ListStripMenuToggle
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={label}
          className={cn(
            ICON_BUTTON,
            'data-[state=open]:bg-(--ui-control-active-background) data-[state=open]:text-foreground'
          )}
          size="icon"
          variant="ghost"
        >
          <Codicon name="kebab-vertical" size="0.8125rem" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44" sideOffset={6}>
        {toggle && (
          <DropdownMenuItem
            disabled={toggle.disabled}
            onSelect={event => {
              event.preventDefault()
              toggle.onToggle(!toggle.checked)
            }}
          >
            <span className="min-w-0 flex-1 truncate">{toggle.label}</span>
            <Switch
              checked={toggle.checked}
              className={cn('pointer-events-none shrink-0', !toggle.checked && 'opacity-60')}
              size="xs"
              tabIndex={-1}
            />
          </DropdownMenuItem>
        )}
        {items.map(item => (
          <DropdownMenuItem disabled={item.disabled} key={item.label} onSelect={item.onSelect}>
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const LIST_STRIP_LABEL_CLASS = 'text-[0.68rem] font-medium text-muted-foreground/70'

export function ListStripLabel({ children }: { children: ReactNode }) {
  return <span className={LIST_STRIP_LABEL_CLASS} role="status">{children}</span>
}

export function ListStripButton({
  active,
  children,
  disabled,
  onClick
}: {
  active?: boolean
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      className={cn(
        LIST_STRIP_LABEL_CLASS,
        'cursor-pointer transition-colors disabled:opacity-40',
        active ? 'text-foreground' : 'text-muted-foreground/70 hover:text-foreground'
      )}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  )
}

export interface CapRowProps {
  action?: ReactNode
  active: boolean
  busy?: boolean
  enabled: boolean
  meta?: ReactNode
  onSelect: () => void
  onToggle?: (checked: boolean) => void
  rowId?: string
  subtitle?: ReactNode
  title: string
  toggleLabel?: string
}

export function CapRow({
  action,
  active,
  busy,
  enabled,
  meta,
  onSelect,
  onToggle,
  rowId,
  subtitle,
  title,
  toggleLabel
}: CapRowProps) {
  return (
    <div
      className={cn(
        'group/row row-hover flex w-full shrink-0 items-center rounded-md [content-visibility:auto] hover:text-foreground',
        subtitle ? 'h-11' : 'h-8',
        active ? 'bg-(--ui-row-active-background) text-foreground' : 'text-(--ui-text-secondary)'
      )}
      id={rowId}
    >
      <RowButton
        className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md pl-2 pr-1.5 text-left"
        onClick={onSelect}
      >
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block truncate text-[0.78rem]',
              enabled ? 'font-medium text-foreground/85' : 'font-normal text-muted-foreground/60'
            )}
          >
            {title}
          </span>
          {subtitle != null && (
            <span className="flex min-w-0 items-center gap-1 text-[0.62rem] text-muted-foreground/50">
              {typeof subtitle === 'string' ? <span className="truncate">{subtitle}</span> : subtitle}
            </span>
          )}
        </span>
        {meta != null && (
          <span className="shrink-0 rounded bg-(--ui-bg-quinary) px-1 py-px text-[0.6rem] tabular-nums leading-3.5 text-(--ui-text-tertiary)">
            {meta}
          </span>
        )}
      </RowButton>
      {action != null ? (
        <span className="mr-1.5 flex shrink-0 items-center">{action}</span>
      ) : (
        <Switch
          aria-label={toggleLabel ?? title}
          checked={enabled}
          className={cn('mr-1.5 shrink-0 cursor-pointer', !enabled && 'opacity-60')}
          disabled={busy}
          onCheckedChange={onToggle}
          size="xs"
          title={toggleLabel ?? title}
        />
      )}
    </div>
  )
}

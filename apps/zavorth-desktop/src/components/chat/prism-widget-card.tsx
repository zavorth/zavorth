import { useStore } from '@nanostores/react'
import { ArrowUpRight, Pin } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useCallback } from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import {
  $desktopWidgets,
  openWidgetInRail,
  togglePinDesktopWidget,
  upsertDesktopWidget,
  type DesktopWidgetSpec
} from '@/store/widgets'
import { WIDGET_SHELL_CLASS } from './widget-shell'
import { DesktopPrismWidgetHost } from './prism-widget-host'

export interface PrismWidgetCardProps {
  spec: Partial<DesktopWidgetSpec> & { title: string }
  className?: string
}

export function PrismWidgetCard({ spec, className }: PrismWidgetCardProps) {
  const { t } = useI18n()
  const widgets = useStore($desktopWidgets)

  // Ensure registered in store
  const widget = spec.id && widgets[spec.id] ? widgets[spec.id] : upsertDesktopWidget(spec)

  const handleTogglePin = useCallback(() => {
    togglePinDesktopWidget(widget.id)
  }, [widget.id])

  const handleOpenInRail = useCallback(() => {
    openWidgetInRail(widget.id)
  }, [widget.id])

  return (
    <div
      className={cn(
        WIDGET_SHELL_CLASS,
        'group/prism-widget my-2 flex w-full max-w-xl flex-col gap-2.5 border border-white/5 shadow-lg backdrop-blur-xl transition-all',
        className
      )}
      data-slot="aui_prism-widget-card"
    >
      {/* Native Card Header Chrome */}
      <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-emerald-500/10 text-emerald-400">
            <Codicon name="symbol-misc" size="0.875rem" />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-xs font-semibold text-zinc-200">{widget.title}</span>
            {widget.template && (
              <span className="truncate font-mono text-[0.625rem] text-zinc-500 uppercase tracking-wider">
                {widget.template}
              </span>
            )}
          </div>
        </div>

        {/* Native Action Controls - No emojis */}
        <div className="flex items-center gap-1">
          <Tip label={widget.pinned ? 'Unpin widget' : 'Pin widget'}>
            <Button
              aria-label={widget.pinned ? 'Unpin widget' : 'Pin widget'}
              className={cn(
                'size-6 rounded-md p-0 text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-200',
                widget.pinned && 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
              )}
              onClick={handleTogglePin}
              size="icon-xs"
              variant="ghost"
            >
              <Pin className={cn('size-3.5', widget.pinned && 'fill-current')} />
            </Button>
          </Tip>

          <Tip label="Open in side panel">
            <Button
              aria-label="Open in side panel"
              className="size-6 rounded-md p-0 text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-200"
              onClick={handleOpenInRail}
              size="icon-xs"
              variant="ghost"
            >
              <Codicon name="layout-sidebar-right" size="0.875rem" />
            </Button>
          </Tip>
        </div>
      </div>

      {/* Embedded Sandboxed Living Surface */}
      <div className="relative w-full">
        <DesktopPrismWidgetHost spec={widget} widgetId={widget.id} />
      </div>
    </div>
  )
}

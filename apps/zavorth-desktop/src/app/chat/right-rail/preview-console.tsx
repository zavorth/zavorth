import { useStore } from '@nanostores/react'
import type { CSSProperties, MutableRefObject, PointerEvent as ReactPointerEvent, ReactElement, RefObject } from 'react'
import { useEffect, useMemo, useRef } from 'react'

import { requestComposerInsert } from '@/app/chat/composer/focus'
import { CopyButton } from '@/components/ui/copy-button'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { PanelBottom, Send, Trash2 } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { notify } from '@/store/notifications'

import type { ConsoleEntry, PreviewConsoleState } from './preview-console-state'

const LOG_LEVEL_NAMES: Record<number, string> = {
  0: 'log',
  1: 'info',
  2: 'warn',
  3: 'error'
}

const LOG_LEVEL_STYLES: Record<number, string> = {
  0: 'text-foreground',
  1: 'text-sky-700 dark:text-sky-300',
  2: 'text-amber-700 dark:text-amber-300',
  3: 'text-destructive'
}

const SCROLL_PIN_THRESHOLD_PX = 24
const RESIZE_HEADER_MIN_HEIGHT_PX = 32

export function compactUrl(sourceValue: string): string {
  try {
    const parsed = new URL(sourceValue)
    if (parsed.protocol === 'file:') {
      return decodeURIComponent(parsed.pathname)
    }
    return `${parsed.host}${parsed.pathname}${parsed.search}`
  } catch {
    return sourceValue
  }
}

export function formatLogLine(entry: ConsoleEntry): string {
  const prefix = `[${LOG_LEVEL_NAMES[entry.level] || 'log'}]`
  const suffix = entry.source ? ` (${compactUrl(entry.source)}${entry.line ? `:${entry.line}` : ''})` : ''
  return `${prefix} ${entry.message}${suffix}`.trim()
}

export function formatConsoleEntries(entries: ConsoleEntry[]): string {
  return entries.map(formatLogLine).join('\n')
}

export function isNearConsoleBottom(container: HTMLDivElement | null): boolean {
  if (!container) {
    return true
  }
  return container.scrollHeight - container.scrollTop - container.clientHeight <= SCROLL_PIN_THRESHOLD_PX
}

export function clampConsoleHeight(heightValue: number): number {
  return Math.max(heightValue, RESIZE_HEADER_MIN_HEIGHT_PX)
}

interface ConsoleRowProps {
  copyText: string
  log: ConsoleEntry
  onSend: () => void
  onToggleSelect: () => void
  selected: boolean
}

function ConsoleRow({ copyText, log, onSend, onToggleSelect, selected }: ConsoleRowProps): ReactElement {
  const { t } = useI18n()
  const consoleTranslations = t.preview.console

  return (
    <div
      className={cn(
        'group/row grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-start gap-2 rounded-md border border-transparent px-1 py-1 transition-colors hover:bg-accent/40',
        selected && 'border-border/60 bg-accent/40'
      )}
    >
      <Tip label={selected ? consoleTranslations.deselect : consoleTranslations.select}>
        <button
          className={cn(
            'mt-0.5 text-left uppercase opacity-70 transition-colors hover:opacity-100',
            LOG_LEVEL_STYLES[log.level] ?? LOG_LEVEL_STYLES[0]
          )}
          onClick={onToggleSelect}
          type="button"
        >
          {LOG_LEVEL_NAMES[log.level] || 'log'}
        </button>
      </Tip>
      <div className="min-w-0" data-selectable-text="true">
        <span className={cn('block wrap-break-word', LOG_LEVEL_STYLES[log.level] ?? LOG_LEVEL_STYLES[0])}>
          {log.message}
        </span>
        {log.source && (
          <span className="block truncate text-muted-foreground/60">
            {compactUrl(log.source)}
            {log.line ? `:${log.line}` : ''}
          </span>
        )}
      </div>
      <span className="opacity-0 transition-opacity group-hover/row:opacity-100">
        <CopyButton
          appearance="inline"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          errorMessage={consoleTranslations.copyFailed}
          iconClassName="size-3"
          label={consoleTranslations.copyEntry}
          showLabel={false}
          text={copyText}
        />
        <Tip label={consoleTranslations.sendEntry}>
          <button
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            onClick={onSend}
            type="button"
          >
            <Send className="size-3" />
          </button>
        </Tip>
      </span>
    </div>
  )
}

interface PreviewConsolePanelProps {
  consoleBodyRef: RefObject<HTMLDivElement | null>
  consoleShouldStickRef: MutableRefObject<boolean>
  consoleState: PreviewConsoleState
  startConsoleResize: (event: ReactPointerEvent<HTMLDivElement>) => void
}

export function PreviewConsolePanel({
  consoleBodyRef,
  consoleShouldStickRef,
  consoleState,
  startConsoleResize
}: PreviewConsolePanelProps): ReactElement {
  const { t } = useI18n()
  const consoleTranslations = t.preview.console
  const activeHeight = useStore(consoleState.$height)
  const logItems = useStore(consoleState.$logs)
  const selectedLogIds = useStore(consoleState.$selectedLogIds)
  const filteredSelection = useMemo(
    () => logItems.filter(entry => selectedLogIds.has(entry.id)),
    [logItems, selectedLogIds]
  )
  const dispatchableLogs = filteredSelection.length > 0 ? filteredSelection : logItems
  const animationFrameRef = useRef<number | null>(null)

  useEffect(() => {
    if (!consoleShouldStickRef.current) {
      return
    }

    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = null
    }

    animationFrameRef.current = window.requestAnimationFrame(() => {
      animationFrameRef.current = null
      const targetElement = consoleBodyRef.current
      targetElement?.scrollTo({ top: targetElement.scrollHeight })
    })

    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }
    }
  }, [consoleBodyRef, activeHeight, consoleShouldStickRef, logItems])

  function forwardLogsToComposer(entries: ConsoleEntry[]) {
    if (entries.length === 0) {
      return
    }

    const payloadText = [consoleTranslations.promptHeader, '```', ...entries.map(formatLogLine), '```'].join('\n')

    requestComposerInsert(payloadText, { mode: 'block', target: 'main' })
    consoleState.clearSelection()
    notify({
      kind: 'success',
      title: consoleTranslations.sentTitle,
      message: consoleTranslations.sentMessage(entries.length)
    })
  }

  return (
    <div
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex h-(--preview-console-height) min-h-8 flex-col overflow-hidden border-t border-border/60 bg-background"
      style={{ '--preview-console-height': `${activeHeight}px` } as CSSProperties}
    >
      <div
        aria-label={consoleTranslations.resize}
        className="group absolute inset-x-0 -top-1 z-1 h-2 cursor-row-resize"
        onDoubleClick={() => consoleState.setHeight(RESIZE_HEADER_MIN_HEIGHT_PX)}
        onPointerDown={startConsoleResize}
        role="separator"
      >
        <span className="absolute left-1/2 top-1/2 h-0.75 w-23 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted-foreground/80 opacity-0 transition-opacity duration-100 group-hover:opacity-[0.5]" />
      </div>
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-border/50 px-2">
        <div className="flex items-center gap-2 text-[0.6875rem] font-medium text-muted-foreground">
          <PanelBottom className="size-3.5" />
          {consoleTranslations.title}
          {selectedLogIds.size > 0 && (
            <span className="rounded-full bg-muted px-1.5 py-px text-[0.5625rem] text-muted-foreground">
              {consoleTranslations.selected(selectedLogIds.size)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.625rem] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            disabled={dispatchableLogs.length === 0}
            onClick={() => forwardLogsToComposer(dispatchableLogs)}
            type="button"
          >
            <Send className="size-3" />
            {consoleTranslations.sendToChat}
          </button>
          <CopyButton
            appearance="inline"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.625rem] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            disabled={dispatchableLogs.length === 0}
            errorMessage={consoleTranslations.copyFailed}
            iconClassName="size-3"
            label={filteredSelection.length > 0 ? consoleTranslations.copySelected : consoleTranslations.copyAll}
            text={() => formatConsoleEntries(dispatchableLogs)}
          >
            {consoleTranslations.copy}
          </CopyButton>
          <button
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.625rem] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            disabled={logItems.length === 0}
            onClick={consoleState.clear}
            type="button"
          >
            <Trash2 className="size-3" />
            {consoleTranslations.clear}
          </button>
        </div>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto px-2 py-1.5 font-mono text-[0.6875rem] leading-relaxed"
        ref={consoleBodyRef}
      >
        {logItems.length > 0 ? (
          logItems.map(entry => {
            const isEntrySelected = selectedLogIds.has(entry.id)
            return (
              <ConsoleRow
                copyText={formatLogLine(entry)}
                key={entry.id}
                log={entry}
                onSend={() => forwardLogsToComposer([entry])}
                onToggleSelect={() => consoleState.toggleSelection(entry.id)}
                selected={isEntrySelected}
              />
            )
          })
        ) : (
          <div className="py-2 text-muted-foreground/70">{consoleTranslations.empty}</div>
        )}
      </div>
    </div>
  )
}

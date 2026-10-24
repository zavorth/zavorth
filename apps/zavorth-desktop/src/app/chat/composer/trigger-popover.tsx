import type { Unstable_TriggerItem } from '@assistant-ui/core'
import { Fragment, useEffect, useRef } from 'react'

import { referenceKind, referenceStyle } from '@/components/assistant-ui/reference-kinds'
import { Codicon } from '@/components/ui/codicon'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

import { COMPLETION_DRAWER_BELOW_CLASS, COMPLETION_DRAWER_CLASS, CompletionDrawerEmpty } from './completion-drawer'
import type { DirectiveScope } from './text-utils'

interface RowMeta {
  display?: string
  group?: string
  meta?: string
}

function resolveRowKind(item: Unstable_TriggerItem, isSlash: boolean): string {
  const itemMeta = item.metadata as (RowMeta & { rawText?: string }) | undefined

  if (isSlash) {
    const trimmedGroup = itemMeta?.group?.trim()
    return trimmedGroup === 'Skills' ? 'skill' : trimmedGroup === 'Themes' ? 'theme' : 'command'
  }

  const rawDirective = itemMeta?.rawText || item.label

  if (rawDirective.startsWith('@diff')) {
    return 'diff'
  }

  if (rawDirective.startsWith('@staged')) {
    return 'staged'
  }

  return item.type
}

const ROW_CLASS = [
  'relative flex w-full cursor-default select-none items-center gap-2 rounded-md px-2 py-1 text-left',
  'outline-hidden transition-colors hover:bg-(--ui-bg-tertiary)',
  'data-[highlighted]:bg-(--ui-bg-tertiary) data-[highlighted]:text-foreground'
].join(' ')

const GROUP_HEADER_CLASS =
  'select-none px-2 pb-0.5 text-[0.625rem] font-semibold uppercase tracking-wider text-(--ui-text-tertiary)'

export interface ComposerTriggerPopoverProps {
  activeIndex: number
  items: readonly Unstable_TriggerItem[]
  kind: '@' | '/' | ':'
  loading: boolean
  onHover: (index: number) => void
  onPick: (item: Unstable_TriggerItem) => void
  placement?: 'bottom' | 'top'
  scope?: DirectiveScope
}

export function ComposerTriggerPopover({
  activeIndex,
  items,
  kind,
  loading,
  onHover,
  onPick,
  placement = 'top',
  scope
}: ComposerTriggerPopoverProps) {
  const { t } = useI18n()
  const composerLocale = t.composer
  const isSlash = kind === '/'
  const isEmoji = kind === ':'
  const listElementRef = useRef<HTMLDivElement>(null)
  const lastHoverIndexRef = useRef(-1)

  useEffect(() => {
    const listElement = listElementRef.current

    if (!listElement) {
      return
    }

    const isHoverEcho = activeIndex === lastHoverIndexRef.current
    lastHoverIndexRef.current = -1

    if (isHoverEcho) {
      return
    }

    if (activeIndex === 0) {
      listElement.scrollTop = 0
      return
    }

    const highlightedRow = listElement.querySelector<HTMLElement>('[data-highlighted]')
    if (!highlightedRow) {
      return
    }

    const containerRect = listElement.getBoundingClientRect()
    const itemRect = highlightedRow.getBoundingClientRect()
    const topBoundary = containerRect.top + listElement.clientTop
    const bottomBoundary = topBoundary + listElement.clientHeight
    const topDisplacement = itemRect.top - topBoundary
    const bottomDisplacement = itemRect.bottom - bottomBoundary
    const isOverflowingTop = topDisplacement < 0
    const isOverflowingBottom = bottomDisplacement > 0

    if (isOverflowingTop === isOverflowingBottom) {
      return
    }

    listElement.scrollTop +=
      Math.abs(topDisplacement) < Math.abs(bottomDisplacement) ? topDisplacement : bottomDisplacement
  }, [activeIndex, items])

  let activeSectionGroup: string | undefined

  return (
    <div
      className={placement === 'bottom' ? COMPLETION_DRAWER_BELOW_CLASS : COMPLETION_DRAWER_CLASS}
      data-slot="composer-completion-drawer"
      data-state="open"
      onMouseDown={event => event.preventDefault()}
      ref={listElementRef}
      role="listbox"
    >
      {scope && <div className={cn(GROUP_HEADER_CLASS, 'pt-0.5')}>{referenceStyle(scope).label}</div>}
      {items.length === 0 ? (
        loading ? (
          <div className="flex items-center gap-2 px-2 py-1.5 text-(--ui-text-tertiary)">
            <GlyphSpinner ariaLabel={composerLocale.lookupLoading} className="text-foreground/70" spinner="braille" />
            <span>{composerLocale.lookupLoading}</span>
          </div>
        ) : (
          <CompletionDrawerEmpty title={composerLocale.lookupNoMatches}>
            {kind === '@' ? (
              <>
                {composerLocale.lookupTry} <span className="font-mono text-foreground/80">@file:</span>{' '}
                {composerLocale.lookupOr} <span className="font-mono text-foreground/80">@folder:</span>.
              </>
            ) : isEmoji ? (
              <>
                {composerLocale.lookupTry} <span className="font-mono text-foreground/80">:joy:</span>.
              </>
            ) : (
              <>
                {composerLocale.lookupTry} <span className="font-mono text-foreground/80">/help</span>.
              </>
            )}
          </CompletionDrawerEmpty>
        )
      ) : (
        items.map((item, index) => {
          const itemMetadata = item.metadata as RowMeta | undefined
          const labelText = itemMetadata?.display ?? (isSlash ? `/${item.label}` : item.label)
          const subtitleText = itemMetadata?.meta || item.description
          const categoryGroup = itemMetadata?.group?.trim()
          const shouldRenderGroupHeader = isSlash && Boolean(categoryGroup) && categoryGroup !== activeSectionGroup
          const isInitialHeader = activeSectionGroup === undefined
          activeSectionGroup = categoryGroup || activeSectionGroup
          const isRowSelected = index === activeIndex
          const resolvedType = referenceKind(resolveRowKind(item, isSlash))

          return (
            <Fragment key={item.id}>
              {shouldRenderGroupHeader && (
                <div className={cn(GROUP_HEADER_CLASS, isInitialHeader ? 'pt-0.5' : 'pt-2')}>{categoryGroup}</div>
              )}
              <Tip
                delayDuration={400}
                label={kind === '/' ? subtitleText : undefined}
                placement="row"
                sideOffset={4}
              >
                <button
                  className={ROW_CLASS}
                  data-highlighted={isRowSelected ? '' : undefined}
                  onClick={() => onPick(item)}
                  onMouseEnter={() => {
                    lastHoverIndexRef.current = index === activeIndex ? -1 : index
                    onHover(index)
                  }}
                  type="button"
                >
                  {isEmoji ? (
                    <span className="min-w-0 shrink truncate leading-5 text-foreground">{labelText}</span>
                  ) : (
                    <>
                      <span className="grid size-4 shrink-0 place-items-center text-(--ref-color)" data-ref={resolvedType}>
                        <Codicon name={referenceStyle(resolvedType).codicon} size="0.875rem" />
                      </span>
                      <span className="min-w-0 shrink truncate font-medium leading-5 text-foreground">{labelText}</span>
                      {subtitleText && (
                        <span className="min-w-0 flex-1 truncate leading-5 text-(--ui-text-tertiary)">
                          {subtitleText}
                        </span>
                      )}
                    </>
                  )}
                </button>
              </Tip>
            </Fragment>
          )
        })
      )}
    </div>
  )
}

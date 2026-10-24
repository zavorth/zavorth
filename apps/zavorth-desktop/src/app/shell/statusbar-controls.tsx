import { useStore } from '@nanostores/react'
import { type ComponentProps, memo, type ReactNode, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'

import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tip, TipKeybindLabel, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { ContribRender } from '@/contrib/react/boundary'
import { useI18n } from '@/i18n'
import { useKeybindHint } from '@/lib/keybinds/use-keybind-hint'
import { cn } from '@/lib/utils'
import {
  $statusbarHiddenIds,
  isStatusbarLayoutDefault,
  resetStatusbarLayout,
  setStatusbarItemVisible,
  toggleStatusbarVisible
} from '@/store/statusbar-prefs'

const STATUSBAR_INTERACTIVE_STYLE =
  'inline-flex h-full items-center gap-1 rounded-none px-1.5 text-[0.6875rem] text-(--ui-text-tertiary) transition-colors hover:bg-(--chrome-action-hover) hover:text-foreground disabled:cursor-default disabled:opacity-45'

export interface StatusbarMenuItem {
  readonly id: string
  readonly icon?: ReactNode
  readonly label: string
  readonly className?: string
  readonly disabled?: boolean
  readonly hidden?: boolean
  readonly href?: string
  readonly onSelect?: () => void
  readonly title?: string
  readonly to?: string
}

export interface StatusbarItem {
  readonly id: string
  readonly render?: () => ReactNode
  readonly label?: ReactNode
  readonly detail?: ReactNode
  readonly icon?: ReactNode
  readonly className?: string
  readonly disabled?: boolean
  readonly hidden?: boolean
  readonly href?: string
  readonly menuAlign?: 'center' | 'end' | 'start'
  readonly menuClassName?: string
  readonly menuContent?: ((close: () => void) => ReactNode) | ReactNode
  readonly menuItems?: readonly StatusbarMenuItem[]
  readonly onSelect?: (modifiers: StatusbarSelectModifiers) => void
  readonly actionId?: string
  readonly title?: string
  readonly to?: string
  readonly variant?: 'action' | 'link' | 'menu' | 'text'
  readonly toggleLabel?: string
  readonly lockedVisible?: boolean
}

export interface StatusbarSelectModifiers {
  readonly shiftKey: boolean
}

export type StatusbarItemSide = 'left' | 'right'
export type SetStatusbarItemGroup = (id: string, items: readonly StatusbarItem[], side?: StatusbarItemSide) => void

export interface StatusbarControlsProps extends ComponentProps<'footer'> {
  readonly leftItems?: readonly StatusbarItem[]
  readonly items?: readonly StatusbarItem[]
}

export function StatusbarControls({
  className,
  leftItems = [],
  items = [],
  ...restFooterProps
}: StatusbarControlsProps) {
  const routerNavigate = useNavigate()
  const hiddenItemIds = useStore($statusbarHiddenIds)

  const isItemRenderable = (entry: StatusbarItem): boolean =>
    !entry.hidden && (entry.lockedVisible || !entry.toggleLabel || !hiddenItemIds.includes(entry.id))

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <footer
          className={cn(
            'flex h-5 shrink-0 items-stretch justify-between gap-2 bg-(--ui-sidebar-surface-background) px-1 py-0 text-(--ui-text-tertiary) [-webkit-app-region:no-drag]',
            className
          )}
          data-slot="statusbar"
          {...restFooterProps}
        >
          <div className="flex min-w-0 items-stretch gap-0.5 overflow-x-clip">
            {leftItems.filter(isItemRenderable).map(item => (
              <StatusbarItemView item={item} key={`left:${item.id}`} navigate={routerNavigate} />
            ))}
          </div>
          <div className="flex min-w-0 items-stretch gap-0.5 overflow-x-clip">
            {items.filter(isItemRenderable).map(item => (
              <StatusbarItemView item={item} key={`right:${item.id}`} navigate={routerNavigate} />
            ))}
          </div>
        </footer>
      </ContextMenuTrigger>
      <StatusbarVisibilityMenu hiddenIds={hiddenItemIds} items={items} leftItems={leftItems} />
    </ContextMenu>
  )
}

function StatusbarVisibilityMenu({
  hiddenIds,
  items,
  leftItems
}: {
  readonly hiddenIds: readonly string[]
  readonly items: readonly StatusbarItem[]
  readonly leftItems: readonly StatusbarItem[]
}) {
  const { t } = useI18n()
  const copy = t.shell.statusbar

  const registeredToggles = useMemo(() => {
    const encounteredSet = new Set<string>()

    return [...leftItems, ...items].filter(entry => {
      if (!entry.toggleLabel || encounteredSet.has(entry.id)) {
        return false
      }
      encounteredSet.add(entry.id)
      return true
    })
  }, [items, leftItems])

  return (
    <ContextMenuContent className="w-52">
      {registeredToggles.length > 0 && (
        <>
          <ContextMenuLabel>{copy.customizeTitle}</ContextMenuLabel>
          <ContextMenuSeparator />
          {registeredToggles.map(toggleEntry => (
            <ContextMenuCheckboxItem
              checked={toggleEntry.lockedVisible || !hiddenIds.includes(toggleEntry.id)}
              disabled={toggleEntry.lockedVisible}
              key={toggleEntry.id}
              onCheckedChange={isVisible => setStatusbarItemVisible(toggleEntry.id, isVisible)}
              onSelect={event => event.preventDefault()}
            >
              <span className="truncate">{toggleEntry.toggleLabel}</span>
            </ContextMenuCheckboxItem>
          ))}
          <ContextMenuSeparator />
          <ContextMenuItem
            disabled={isStatusbarLayoutDefault(hiddenIds)}
            onSelect={event => {
              event.preventDefault()
              resetStatusbarLayout()
            }}
          >
            <span className="truncate">{copy.resetStatusbar}</span>
          </ContextMenuItem>
        </>
      )}
      <ContextMenuItem onSelect={toggleStatusbarVisible}>
        <span className="truncate">{copy.hideStatusbar}</span>
        <StatusbarHideShortcutHint />
      </ContextMenuItem>
    </ContextMenuContent>
  )
}

function StatusbarHideShortcutHint() {
  const shortcutHint = useKeybindHint('view.toggleStatusbar')
  return shortcutHint ? <span className="ml-auto pl-2 text-(--ui-text-quaternary)">{shortcutHint}</span> : null
}

const StatusbarItemView = memo(function StatusbarItemView({
  item,
  navigate
}: {
  readonly item: StatusbarItem
  readonly navigate: ReturnType<typeof useNavigate>
}) {
  const [isDropdownActive, setIsDropdownActive] = useState(false)

  if (item.render) {
    return <ContribRender render={item.render} />
  }

  const resolvedTooltipTitle = item.actionId ? (
    <TipKeybindLabel actionId={item.actionId} text={item.title} />
  ) : (
    item.title
  )

  const renderedSlotContent = (
    <>
      {item.icon}
      {item.label && <span className="truncate">{item.label}</span>}
      {item.detail && <span className="truncate text-muted-foreground/80">{item.detail}</span>}
    </>
  )

  if (item.variant === 'menu' && (item.menuContent || Boolean(item.menuItems?.length))) {
    const interactiveTriggerButton = (
      <DropdownMenuTrigger asChild>
        <button
          className={cn(STATUSBAR_INTERACTIVE_STYLE, item.className)}
          disabled={item.disabled}
          type="button"
        >
          {renderedSlotContent}
        </button>
      </DropdownMenuTrigger>
    )

    return (
      <DropdownMenu onOpenChange={setIsDropdownActive} open={isDropdownActive}>
        {item.title ? (
          <TooltipProvider delayDuration={0}>
            <Tooltip>
              <TooltipTrigger asChild>{interactiveTriggerButton}</TooltipTrigger>
              <TooltipContent>{resolvedTooltipTitle}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          interactiveTriggerButton
        )}
        <DropdownMenuContent
          align={item.menuAlign ?? 'start'}
          className={cn('w-56', item.menuContent && 'p-0', item.menuClassName)}
          side="top"
          sideOffset={8}
        >
          {item.menuContent
            ? typeof item.menuContent === 'function'
              ? item.menuContent(() => setIsDropdownActive(false))
              : item.menuContent
            : (item.menuItems ?? [])
                .filter(menuChild => !menuChild.hidden)
                .map(menuChild => (
                  <DropdownMenuItem
                    className={cn('gap-2 text-foreground focus:bg-accent [&_svg]:size-4', menuChild.className)}
                    disabled={menuChild.disabled}
                    key={menuChild.id}
                    onSelect={() => {
                      if (menuChild.to) {
                        navigate(menuChild.to)
                      }
                      menuChild.onSelect?.()
                    }}
                  >
                    {menuChild.href ? (
                      <a
                        className="inline-flex w-full items-center gap-2"
                        href={menuChild.href}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {menuChild.icon}
                        <span className="truncate">{menuChild.label}</span>
                      </a>
                    ) : (
                      <>
                        {menuChild.icon}
                        <span className="truncate">{menuChild.label}</span>
                      </>
                    )}
                  </DropdownMenuItem>
                ))}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  if (item.variant === 'text' && !item.onSelect && !item.to && !item.href) {
    return (
      <Tip label={resolvedTooltipTitle}>
        <div
          className={cn(
            'inline-flex h-full items-center gap-1 px-1.5 text-[0.6875rem] text-(--ui-text-tertiary)',
            item.className
          )}
        >
          {renderedSlotContent}
        </div>
      </Tip>
    )
  }

  if (item.href || item.variant === 'link') {
    return (
      <Tip label={resolvedTooltipTitle}>
        <a
          className={cn(STATUSBAR_INTERACTIVE_STYLE, item.className)}
          href={item.href}
          rel="noreferrer"
          target="_blank"
        >
          {renderedSlotContent}
        </a>
      </Tip>
    )
  }

  return (
    <Tip label={resolvedTooltipTitle}>
      <button
        className={cn(STATUSBAR_INTERACTIVE_STYLE, item.className)}
        disabled={item.disabled}
        onClick={clickEvent => {
          if (item.to) {
            navigate(item.to)
          }
          item.onSelect?.({ shiftKey: clickEvent.shiftKey })
        }}
        type="button"
      >
        {renderedSlotContent}
      </button>
    </Tip>
  )
})

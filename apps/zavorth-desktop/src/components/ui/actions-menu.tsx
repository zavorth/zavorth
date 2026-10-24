/**
 * Zavorth Unified Actions & Context Menu Engine.
 * Single source of truth for kebab dropdowns and matching right-click context menus.
 */

import type * as React from 'react'

import { Codicon } from '@/components/ui/codicon'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'

export interface MenuKit {
  Item: typeof DropdownMenuItem | typeof ContextMenuItem
  Label: typeof DropdownMenuLabel | typeof ContextMenuLabel
  Separator: typeof DropdownMenuSeparator | typeof ContextMenuSeparator
  Sub: typeof DropdownMenuSub | typeof ContextMenuSub
  SubTrigger: typeof DropdownMenuSubTrigger | typeof ContextMenuSubTrigger
  SubContent: typeof DropdownMenuSubContent | typeof ContextMenuSubContent
  copyAppearance: 'context-menu-item' | 'menu-item'
}

export const DROPDOWN_KIT: MenuKit = {
  Item: DropdownMenuItem,
  Label: DropdownMenuLabel,
  Separator: DropdownMenuSeparator,
  Sub: DropdownMenuSub,
  SubContent: DropdownMenuSubContent,
  SubTrigger: DropdownMenuSubTrigger,
  copyAppearance: 'menu-item'
}

export const CONTEXT_KIT: MenuKit = {
  Item: ContextMenuItem,
  Label: ContextMenuLabel,
  Separator: ContextMenuSeparator,
  Sub: ContextMenuSub,
  SubContent: ContextMenuSubContent,
  SubTrigger: ContextMenuSubTrigger,
  copyAppearance: 'context-menu-item'
}

export interface ActionItemSpec {
  className?: string
  disabled?: boolean
  icon?: string
  iconNode?: React.ReactNode
  key?: string
  label: React.ReactNode
  onSelect: (event: Event) => void
  variant?: 'default' | 'destructive'
}

export function renderActionItem(
  kit: MenuKit,
  { className, disabled, icon, iconNode, key, label, onSelect, variant }: ActionItemSpec
): React.JSX.Element {
  return (
    <kit.Item
      className={className}
      disabled={disabled}
      key={key ?? (typeof label === 'string' ? label : undefined)}
      onSelect={onSelect}
      variant={variant}
    >
      {iconNode ?? (icon ? <Codicon name={icon} size="0.875rem" /> : null)}
      {typeof label === 'string' ? <span>{label}</span> : label}
    </kit.Item>
  )
}

export interface ActionsMenuProps extends Pick<
  React.ComponentProps<typeof DropdownMenuContent>,
  'align' | 'side' | 'sideOffset' | 'onCloseAutoFocus'
> {
  children: React.ReactNode
  items: (kit: MenuKit) => React.ReactNode
  ariaLabel?: string
  contentClassName?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

function ActionItems({ items, kit }: { items: ActionsMenuProps['items']; kit: MenuKit }): React.JSX.Element {
  return <>{items(kit)}</>
}

export function ActionsMenu({
  align = 'end',
  ariaLabel,
  children,
  contentClassName,
  items,
  onCloseAutoFocus,
  onOpenChange,
  open,
  side,
  sideOffset = 6
}: ActionsMenuProps): React.JSX.Element {
  return (
    <DropdownMenu onOpenChange={onOpenChange} open={open}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        aria-label={ariaLabel}
        className={contentClassName}
        onCloseAutoFocus={onCloseAutoFocus}
        side={side}
        sideOffset={sideOffset}
      >
        <ActionItems items={items} kit={DROPDOWN_KIT} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export interface ActionsContextMenuProps {
  children: React.ReactNode
  items: (kit: MenuKit) => React.ReactNode
  ariaLabel?: string
  contentClassName?: string
  disabled?: boolean
  onCloseAutoFocus?: (event: Event) => void
}

export function ActionsContextMenu({
  ariaLabel,
  children,
  contentClassName,
  disabled,
  items,
  onCloseAutoFocus
}: ActionsContextMenuProps): React.JSX.Element {
  if (disabled) {
    return <>{children}</>
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent aria-label={ariaLabel} className={contentClassName} onCloseAutoFocus={onCloseAutoFocus}>
        <ActionItems items={items} kit={CONTEXT_KIT} />
      </ContextMenuContent>
    </ContextMenu>
  )
}

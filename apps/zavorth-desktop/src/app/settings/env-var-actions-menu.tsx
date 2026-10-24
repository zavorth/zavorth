import type * as React from 'react'

import {
  type ActionItemSpec,
  ActionsContextMenu,
  ActionsMenu,
  type MenuKit,
  renderActionItem
} from '@/components/ui/actions-menu'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import { openExternalLink } from '@/lib/external-link'
import { triggerHaptic } from '@/lib/haptics'
import { ExternalLink, Eye, EyeOff, KeyRound, Trash2 } from '@/lib/icons'
import { cn } from '@/lib/utils'

export interface EnvVarActions {
  readonly clearDisabled?: boolean
  readonly docsUrl?: string | null
  readonly isRevealed?: boolean
  readonly isSet: boolean
  readonly label: string
  readonly onClear?: () => void
  readonly onEdit: () => void
  readonly onManageKeys?: () => void
  readonly onReveal?: () => void
  readonly showReveal?: boolean
}

function useEnvVarActionsList({
  clearDisabled = false,
  docsUrl,
  isRevealed = false,
  isSet,
  onClear,
  onEdit,
  onManageKeys,
  onReveal,
  showReveal = true
}: EnvVarActions) {
  const { t } = useI18n()
  const copy = t.settings.envActions
  const canClear = isSet && Boolean(onClear)
  const canReveal = isSet && showReveal && Boolean(onReveal)
  const canManage = isSet && Boolean(onManageKeys)
  const hasDocumentation = Boolean(docsUrl?.trim())

  return (kit: MenuKit) => {
    const actionSpecs: ActionItemSpec[] = []

    if (hasDocumentation && docsUrl) {
      actionSpecs.push({
        iconNode: <ExternalLink className="size-3.5" />,
        key: 'docs',
        label: copy.docs,
        onSelect: event => {
          event.preventDefault()
          triggerHaptic('selection')
          openExternalLink(docsUrl)
        }
      })
    }

    if (canReveal && onReveal) {
      actionSpecs.push({
        iconNode: isRevealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />,
        key: 'reveal',
        label: isRevealed ? copy.hideValue : copy.revealValue,
        onSelect: () => {
          triggerHaptic('selection')
          onReveal()
        }
      })
    }

    actionSpecs.push({
      icon: 'edit',
      key: 'edit',
      label: isSet ? copy.replace : copy.set,
      onSelect: () => {
        triggerHaptic('selection')
        onEdit()
      }
    })

    if (canManage && onManageKeys) {
      actionSpecs.push({
        iconNode: <KeyRound className="size-3.5" />,
        key: 'manage-keys',
        label: copy.manageInKeys,
        onSelect: () => {
          triggerHaptic('selection')
          onManageKeys()
        }
      })
    }

    return (
      <>
        {actionSpecs.map(spec => renderActionItem(kit, spec))}
        {canClear && onClear && (
          <>
            <kit.Separator />
            {renderActionItem(kit, {
              disabled: clearDisabled,
              iconNode: <Trash2 className="size-3.5" />,
              key: 'clear',
              label: copy.clear,
              onSelect: () => {
                triggerHaptic('warning')
                onClear()
              },
              variant: 'destructive'
            })}
          </>
        )}
      </>
    )
  }
}

export interface EnvVarActionsMenuProps
  extends EnvVarActions, Pick<React.ComponentProps<typeof ActionsMenu>, 'align' | 'sideOffset'> {
  readonly children: React.ReactNode
}

export function EnvVarActionsMenu({
  align = 'end',
  children,
  sideOffset = 6,
  ...actions
}: EnvVarActionsMenuProps) {
  const { t } = useI18n()
  const copy = t.settings.envActions
  const menuItems = useEnvVarActionsList(actions)

  return (
    <ActionsMenu
      align={align}
      ariaLabel={copy.actions}
      contentClassName="w-44"
      items={menuItems}
      sideOffset={sideOffset}
    >
      {children}
    </ActionsMenu>
  )
}

export interface EnvVarContextMenuProps extends EnvVarActions {
  readonly children: React.ReactNode
}

export function EnvVarContextMenu({ children, ...actions }: EnvVarContextMenuProps) {
  const { t } = useI18n()
  const copy = t.settings.envActions
  const menuItems = useEnvVarActionsList(actions)

  return (
    <ActionsContextMenu ariaLabel={copy.actions} contentClassName="w-44" items={menuItems}>
      {children}
    </ActionsContextMenu>
  )
}

export function EnvVarActionsTrigger({
  className,
  ...buttonProps
}: Omit<React.ComponentProps<typeof Button>, 'size' | 'variant'>) {
  const { t } = useI18n()
  const copy = t.settings.envActions

  return (
    <Button
      aria-label={copy.actions}
      className={cn('text-muted-foreground hover:text-foreground', className)}
      size="icon-sm"
      variant="ghost"
      {...buttonProps}
    >
      <Codicon name="ellipsis" size="0.875rem" />
    </Button>
  )
}

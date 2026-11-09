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
  clearDisabled?: boolean
  docsUrl?: string | null
  isRevealed?: boolean
  isSet: boolean
  label: string
  onClear?: () => void
  onEdit: () => void
  onManageKeys?: () => void
  onReveal?: () => void
  showReveal?: boolean
}

function useEnvVarActionItems({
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
  const canManageKeys = isSet && Boolean(onManageKeys)
  const hasDocumentation = Boolean(docsUrl?.trim())

  return (kit: MenuKit) => {
    const actionRows: ActionItemSpec[] = []

    if (hasDocumentation) {
      actionRows.push({
        iconNode: <ExternalLink className="size-3.5" />,
        key: 'docs',
        label: copy.docs,
        onSelect: event => {
          event.preventDefault()
          triggerHaptic('selection')
          openExternalLink(docsUrl!)
        }
      })
    }

    if (canReveal && onReveal) {
      actionRows.push({
        iconNode: isRevealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />,
        key: 'reveal',
        label: isRevealed ? copy.hideValue : copy.revealValue,
        onSelect: () => {
          triggerHaptic('selection')
          onReveal()
        }
      })
    }

    actionRows.push({
      icon: 'edit',
      key: 'edit',
      label: isSet ? copy.replace : copy.set,
      onSelect: () => {
        triggerHaptic('selection')
        onEdit()
      }
    })

    if (canManageKeys && onManageKeys) {
      actionRows.push({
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
        {actionRows.map(row => renderActionItem(kit, row))}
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
  extends EnvVarActions,
    Pick<React.ComponentProps<typeof ActionsMenu>, 'align' | 'sideOffset'> {
  children: React.ReactNode
}

export function EnvVarActionsMenu({
  align = 'end',
  children,
  sideOffset = 6,
  ...actions
}: EnvVarActionsMenuProps): React.ReactElement {
  const { t } = useI18n()
  const copy = t.settings.envActions
  const menuItems = useEnvVarActionItems(actions)

  return (
    <ActionsMenu
      align={align}
      ariaLabel={copy.actions}
      contentClassName="w-44 rounded-2xl border border-white/10 bg-background/80 backdrop-blur-xl shadow-xl"
      items={menuItems}
      sideOffset={sideOffset}
    >
      {children}
    </ActionsMenu>
  )
}

export interface EnvVarContextMenuProps extends EnvVarActions {
  children: React.ReactNode
}

export function EnvVarContextMenu({
  children,
  ...actions
}: EnvVarContextMenuProps): React.ReactElement {
  const { t } = useI18n()
  const copy = t.settings.envActions
  const contextItems = useEnvVarActionItems(actions)

  return (
    <ActionsContextMenu
      ariaLabel={copy.actions}
      contentClassName="w-44 rounded-2xl border border-white/10 bg-background/80 backdrop-blur-xl shadow-xl"
      items={contextItems}
    >
      {children}
    </ActionsContextMenu>
  )
}

export function EnvVarActionsTrigger({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'size' | 'variant'>): React.ReactElement {
  const { t } = useI18n()
  const copy = t.settings.envActions

  return (
    <Button
      aria-label={copy.actions}
      className={cn('text-muted-foreground hover:text-foreground', className)}
      size="icon-sm"
      variant="ghost"
      {...props}
    >
      <Codicon name="ellipsis" size="0.875rem" />
    </Button>
  )
}

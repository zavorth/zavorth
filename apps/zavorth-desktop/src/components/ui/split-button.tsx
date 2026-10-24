/**
 * Zavorth Dual Split Button & Alternate Action Dropdown.
 * Fused primary push button with adjacent caret for selecting alternate action defaults.
 */

import type { VariantProps } from 'class-variance-authority'
import type { ReactNode } from 'react'
import * as React from 'react'

import { Codicon } from '@/components/ui/codicon'
import { cn } from '@/lib/utils'

import type { buttonVariants } from './button'
import { Button } from './button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './dropdown-menu'

export interface SplitButtonAction {
  id: string
  label: string
  icon?: ReactNode
}

export interface SplitButtonProps {
  actions: SplitButtonAction[]
  value: string
  onValueChange: (selectedId: string) => void
  onTrigger: (selectedId: string) => void
  disabled?: boolean
  className?: string
  primaryIcon?: ReactNode
  variant?: VariantProps<typeof buttonVariants>['variant']
  size?: VariantProps<typeof buttonVariants>['size']
}

export function SplitButton({
  actions,
  value,
  onValueChange,
  onTrigger,
  disabled,
  className,
  primaryIcon,
  variant = 'secondary',
  size = 'sm'
}: SplitButtonProps): React.JSX.Element | null {
  const activeAction = actions.find(candidate => candidate.id === value) ?? actions[0]

  if (!activeAction) {
    return null
  }

  return (
    <div data-slot="split-button" className={cn('inline-flex min-w-0', className)}>
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled={disabled}
        className="min-w-0 flex-1 rounded-r-none"
        onClick={() => onTrigger(activeAction.id)}
      >
        {primaryIcon ?? activeAction.icon}
        <span className="truncate">{activeAction.label}</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size={size}
            variant={variant}
            disabled={disabled}
            aria-label="More actions"
            className="rounded-l-none border-l border-current/25 px-2"
          >
            <Codicon name="chevron-down" size="0.8rem" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {actions.map(action => (
            <DropdownMenuItem
              key={action.id}
              onSelect={() => {
                onValueChange(action.id)
                onTrigger(action.id)
              }}
            >
              {action.icon}
              <span className="flex-1 truncate">{action.label}</span>
              {action.id === value && <Codicon className="text-(--ui-text-tertiary)" name="check" size="0.75rem" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

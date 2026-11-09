import type { VariantProps } from 'class-variance-authority'
import type { ReactNode } from 'react'

import { Codicon } from '@/components/ui/codicon'
import { cn } from '@/lib/utils'

import type { buttonVariants } from './button'
import { Button } from './button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './dropdown-menu'

export interface SplitButtonAction {
  icon?: ReactNode
  id: string
  label: string
}

export interface SplitButtonProps {
  actions: SplitButtonAction[]
  className?: string
  disabled?: boolean
  onTrigger: (id: string) => void
  onValueChange: (id: string) => void
  primaryIcon?: ReactNode
  size?: VariantProps<typeof buttonVariants>['size']
  value: string
  variant?: VariantProps<typeof buttonVariants>['variant']
}

export function SplitButton({
  actions,
  className,
  disabled,
  onTrigger,
  onValueChange,
  primaryIcon,
  size = 'sm',
  value,
  variant = 'secondary'
}: SplitButtonProps) {
  const activeAction = actions.find(action => action.id === value) ?? actions[0]

  if (!activeAction) {
    return null
  }

  return (
    <div className={cn('inline-flex min-w-0 shadow-sm', className)}>
      <Button
        className="min-w-0 flex-1 rounded-r-none"
        disabled={disabled}
        onClick={() => onTrigger(activeAction.id)}
        size={size}
        variant={variant}
      >
        {primaryIcon ?? activeAction.icon}
        <span className="truncate">{activeAction.label}</span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label="More actions"
            className="rounded-l-none border-l border-white/10 px-2"
            disabled={disabled}
            size={size}
            variant={variant}
          >
            <Codicon name="chevron-down" size="0.8rem" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44 rounded-xl border border-white/10 bg-background/90 shadow-xl backdrop-blur-xl">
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
              {action.id === value && <Codicon className="text-muted-foreground" name="check" size="0.75rem" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

import type { Unstable_TriggerAdapter } from '@assistant-ui/core'
import { ComposerPrimitive } from '@assistant-ui/react'
import type { ReactNode } from 'react'
import { composerPanelCard } from '@/components/chat/composer-dock'
import { cn } from '@/lib/utils'

const DRAWER_SHELL_BASE = cn(
  'absolute left-2 z-50 w-80 max-w-[calc(100%-1rem)] max-h-[min(22rem,calc(100vh-8rem))]',
  'overflow-y-auto overscroll-contain p-1 text-popover-foreground backdrop-blur-md shadow-2xl',
  composerPanelCard
)

export const COMPLETION_DRAWER_CLASS = cn(DRAWER_SHELL_BASE, 'bottom-full mb-1')
export const COMPLETION_DRAWER_BELOW_CLASS = cn(DRAWER_SHELL_BASE, 'top-full mt-1')

export interface ComposerCompletionDrawerProps {
  readonly adapter: Unstable_TriggerAdapter
  readonly ariaLabel: string
  readonly char: string
  readonly children: ReactNode
}

export function ComposerCompletionDrawer({
  adapter,
  ariaLabel,
  char,
  children
}: ComposerCompletionDrawerProps) {
  return (
    <ComposerPrimitive.Unstable_TriggerPopover
      adapter={adapter}
      aria-label={ariaLabel}
      char={char}
      className={COMPLETION_DRAWER_CLASS}
      data-slot="composer-completion-drawer"
    >
      {children}
    </ComposerPrimitive.Unstable_TriggerPopover>
  )
}

export interface CompletionDrawerEmptyProps {
  readonly children?: ReactNode
  readonly title: string
}

export function CompletionDrawerEmpty({ children, title }: CompletionDrawerEmptyProps) {
  return (
    <div className="px-3 py-3 text-xs text-(--ui-text-tertiary) select-none">
      <p className="font-medium text-foreground/70">{title}</p>
      {children && <p className="mt-1 text-xs text-(--ui-text-tertiary)">{children}</p>}
    </div>
  )
}

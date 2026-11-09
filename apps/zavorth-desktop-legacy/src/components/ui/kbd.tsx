import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { comboTokens } from '@/lib/keybinds/combo'
import { cn } from '@/lib/utils'

const COMPACT_KEY_PATTERN = /^[\p{L}\p{N}⌘⌥⇧⌃↵⇥⌫↑↓←→@/?]$/u

const frostedSurface = [
  'border border-white/10',
  'bg-white/5',
  'text-foreground/80',
  'backdrop-blur-sm',
  'shadow-[0_1px_2px_rgba(0,0,0,0.2)]'
]

const kbdVariants = cva(
  'inline-flex shrink-0 items-center justify-center font-mono font-normal leading-none select-none transition-colors',
  {
    defaultVariants: {
      size: 'md',
      variant: 'default'
    },
    variants: {
      size: {
        md: 'rounded-md text-[0.6875rem]',
        sm: 'rounded-[0.25rem] text-[0.625rem]'
      },
      variant: {
        capturing: [
          'border border-primary/50',
          'bg-primary/15',
          'text-primary',
          'shadow-none'
        ],
        default: frostedSurface,
        ghost: [
          'border border-white/5',
          'bg-white/[0.03]',
          'text-foreground/50'
        ],
        inverted: [
          'border border-current/20',
          'bg-current/10',
          'text-current',
          'shadow-[0_1px_0_0_rgba(255,255,255,0.1)]'
        ]
      }
    }
  }
)

function getKbdShapeClass(keyLabel: string, size: 'sm' | 'md' | null | undefined): string {
  const isCompact = COMPACT_KEY_PATTERN.test(keyLabel)

  if (size === 'sm') {
    return isCompact ? 'size-[1.125rem] px-0' : 'h-[1.125rem] min-w-[1.125rem] px-1'
  }

  return isCompact ? 'size-[1.375rem] px-0' : 'h-[1.375rem] min-w-[1.375rem] px-1.5'
}

export interface KbdProps extends React.ComponentProps<'kbd'>, VariantProps<typeof kbdVariants> {}

function Kbd({ children, className, size, variant, ...props }: KbdProps) {
  const labelText = typeof children === 'string' ? children : ''

  return (
    <kbd
      className={cn(kbdVariants({ size, variant }), getKbdShapeClass(labelText, size), className)}
      data-slot="kbd"
      {...props}
    >
      {children}
    </kbd>
  )
}

export interface KbdGroupProps extends Omit<React.ComponentProps<'span'>, 'children'>, VariantProps<typeof kbdVariants> {
  keys: string[]
}

function KbdGroup({ className, keys, size, variant, ...props }: KbdGroupProps) {
  return (
    <span
      aria-label={keys.join(' ')}
      className={cn('inline-flex shrink-0 items-center gap-1', className)}
      data-slot="kbd-group"
      {...props}
    >
      {keys.map((key, index) => (
        <Kbd key={`${key}-${index}`} size={size} variant={variant}>
          {key}
        </Kbd>
      ))}
    </span>
  )
}

export interface KbdComboProps extends Omit<KbdGroupProps, 'keys'> {
  combo: string
}

function KbdCombo({ combo, ...props }: KbdComboProps) {
  return <KbdGroup keys={comboTokens(combo)} {...props} />
}

export { Kbd, KbdCombo, KbdGroup, kbdVariants }

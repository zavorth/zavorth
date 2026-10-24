/**
 * Zavorth Keyboard Keycap Visual Component.
 * Formats shortcut key combinations and modifier symbols into physical keycap tokens.
 */

import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { comboTokens } from '@/lib/keybinds/combo'
import { cn } from '@/lib/utils'

const SINGLE_GLYPH_KEY = /^[\p{L}\p{N}⌘⌥⇧⌃↵⇥⌫↑↓←→@/?]$/u

const SURFACE_BASE = [
  'border-[color-mix(in_srgb,var(--ui-stroke-secondary)_75%,transparent)]',
  'bg-[color-mix(in_srgb,var(--ui-bg-elevated)_94%,var(--dt-foreground)_6%)]',
  'text-[color-mix(in_srgb,var(--dt-foreground)_58%,transparent)]',
  'shadow-[0_1px_0_0_color-mix(in_srgb,var(--ui-stroke-tertiary)_85%,transparent),0_1px_2px_0_color-mix(in_srgb,var(--dt-foreground)_7%,transparent)]'
]

export const kbdVariants = cva(
  'inline-flex shrink-0 items-center justify-center border [font-family:var(--dt-font-kbd)] font-normal leading-none select-none',
  {
    variants: {
      variant: {
        default: SURFACE_BASE,
        ghost: [
          ...SURFACE_BASE,
          'text-[color-mix(in_srgb,var(--dt-foreground)_38%,transparent)]',
          'bg-[color-mix(in_srgb,var(--ui-bg-elevated)_72%,var(--dt-foreground)_3%)]',
          'border-[color-mix(in_srgb,var(--ui-stroke-tertiary)_80%,transparent)]'
        ],
        capturing: [
          'border-[color-mix(in_srgb,var(--theme-primary)_50%,var(--ui-stroke-secondary))]',
          'bg-[color-mix(in_srgb,var(--theme-primary)_10%,var(--ui-bg-elevated))]',
          'text-[color-mix(in_srgb,var(--theme-primary)_88%,transparent)]',
          'shadow-none'
        ],
        inverted: [
          'border-[color-mix(in_srgb,currentColor_22%,transparent)]',
          'bg-[color-mix(in_srgb,currentColor_12%,transparent)]',
          'text-[color-mix(in_srgb,currentColor_88%,transparent)]',
          'shadow-[0_1px_0_0_color-mix(in_srgb,currentColor_18%,transparent)]'
        ]
      },
      size: {
        sm: 'rounded-[0.2rem] text-[0.625rem]',
        md: 'rounded-[0.25rem] text-[0.6875rem]'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'md'
    }
  }
)

function computeShapeClasses(textValue: string, sizeVariant: 'sm' | 'md' | null | undefined): string {
  const isSingle = SINGLE_GLYPH_KEY.test(textValue)
  if (sizeVariant === 'sm') {
    return isSingle ? 'size-[1.125rem] px-0' : 'h-[1.125rem] min-w-[1.125rem] px-1'
  }
  return isSingle ? 'size-[1.375rem] px-0' : 'h-[1.375rem] min-w-[1.375rem] px-1.5'
}

export interface KbdProps extends React.ComponentProps<'kbd'>, VariantProps<typeof kbdVariants> {}

export function Kbd({ children, className, size, variant, ...props }: KbdProps): React.JSX.Element {
  const stringRepresentation = typeof children === 'string' ? children : ''

  return (
    <kbd
      data-slot="kbd"
      className={cn(kbdVariants({ size, variant }), computeShapeClasses(stringRepresentation, size), className)}
      {...props}
    >
      {children}
    </kbd>
  )
}

export interface KbdGroupProps
  extends Omit<React.ComponentProps<'span'>, 'children'>,
    VariantProps<typeof kbdVariants> {
  keys: string[]
}

export function KbdGroup({ className, keys, size, variant, ...props }: KbdGroupProps): React.JSX.Element {
  return (
    <span
      data-slot="kbd-group"
      aria-label={keys.join(' ')}
      className={cn('inline-flex shrink-0 items-center gap-1', className)}
      {...props}
    >
      {keys.map((token, idx) => (
        <Kbd key={`${token}-${idx}`} size={size} variant={variant}>
          {token}
        </Kbd>
      ))}
    </span>
  )
}

export interface KbdComboProps extends Omit<KbdGroupProps, 'keys'> {
  combo: string
}

export function KbdCombo({ combo, ...props }: KbdComboProps): React.JSX.Element {
  return <KbdGroup keys={comboTokens(combo)} {...props} />
}

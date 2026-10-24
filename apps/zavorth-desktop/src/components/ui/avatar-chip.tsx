/**
 * Zavorth Identity Avatar & Monogram Chip.
 * Standardized brand badge and initial fallback for connectors, MCP hosts, and tools.
 */

import type { ComponentPropsWithoutRef, ComponentType, ReactNode, SVGProps } from 'react'
import { forwardRef } from 'react'

import { cn } from '@/lib/utils'

export interface AvatarChipBrand {
  Icon?: ComponentType<SVGProps<SVGSVGElement>>
  color: string
  monochrome?: boolean
  monogram?: string
}

export interface AvatarChipProps extends Omit<ComponentPropsWithoutRef<'span'>, 'children'> {
  brand?: AvatarChipBrand | null
  children?: ReactNode
  name: string
  overlay?: ReactNode
}

const GLYPH_SCALE_CLASS = 'size-[58%]'

export function monogramFor(identifier: string): string {
  return identifier.trim().charAt(0).toUpperCase()
}

export const AvatarChip = forwardRef<HTMLSpanElement, AvatarChipProps>(function AvatarChip(
  { brand, children, className, name, overlay, style, ...restProps },
  forwardedRef
): React.JSX.Element {
  const BrandGlyph = brand?.Icon

  const dynamicChipStyle: React.CSSProperties = brand
    ? {
        backgroundColor: `color-mix(in srgb, ${brand.color} 16%, transparent)`,
        color: brand.monochrome ? undefined : brand.color,
        ...style
      }
    : (style ?? {})

  return (
    <span
      ref={forwardedRef}
      data-slot="avatar-chip"
      className={cn(
        'relative inline-grid size-6 shrink-0 place-items-center rounded-md text-[length:var(--conversation-caption-font-size)] font-medium',
        !brand && 'bg-(--ui-bg-tertiary) text-(--ui-text-tertiary)',
        className
      )}
      style={dynamicChipStyle}
      {...restProps}
    >
      {children ??
        (BrandGlyph ? (
          <BrandGlyph aria-hidden className={GLYPH_SCALE_CLASS} />
        ) : (
          (brand?.monogram ?? monogramFor(name))
        ))}
      {overlay}
    </span>
  )
})

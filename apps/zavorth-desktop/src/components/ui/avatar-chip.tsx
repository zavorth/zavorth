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

const GLYPH_PROPORTION_CLASS = 'size-[58%]'

export const AvatarChip = forwardRef<HTMLSpanElement, AvatarChipProps>(function AvatarChip(
  { brand, children, className, name, overlay, style, ...rest },
  ref
) {
  const BrandIcon = brand?.Icon

  return (
    <span
      className={cn(
        'relative inline-grid size-6 shrink-0 place-items-center rounded-lg text-[length:var(--conversation-caption-font-size)] font-medium transition-colors',
        !brand && 'bg-white/10 text-muted-foreground border border-white/10 backdrop-blur-sm',
        className
      )}
      ref={ref}
      style={
        brand
          ? {
              backgroundColor: `color-mix(in srgb, ${brand.color} 16%, transparent)`,
              color: brand.monochrome ? undefined : brand.color,
              ...style
            }
          : style
      }
      {...rest}
    >
      {children ?? (BrandIcon ? <BrandIcon aria-hidden className={GLYPH_PROPORTION_CLASS} /> : (brand?.monogram ?? monogramFor(name)))}
      {overlay}
    </span>
  )
})

export const monogramFor = (name: string): string => name.trim().charAt(0).toUpperCase()

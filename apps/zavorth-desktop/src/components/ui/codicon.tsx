/**
 * Zavorth Codicon Typography & Glyph Icon Component.
 * Integrates VS Code compatible glyphs with spin modifiers and icon adaptor utilities.
 */

import type { Icon } from '@tabler/icons-react'
import type * as React from 'react'

import { cn } from '@/lib/utils'

export interface CodiconProps extends React.HTMLAttributes<HTMLElement> {
  name: string
  size?: number | string
  spinning?: boolean
}

export function Codicon({
  className,
  name,
  size,
  spinning = false,
  style,
  ...restProps
}: CodiconProps): React.JSX.Element {
  const dynamicStyle: React.CSSProperties = {
    ...(size !== undefined && size !== '' ? { fontSize: size } : {}),
    ...style
  }

  return (
    <i
      aria-hidden="true"
      data-slot="codicon"
      className={cn('codicon', `codicon-${name}`, spinning && 'codicon-modifier-spin', className)}
      style={dynamicStyle}
      {...restProps}
    />
  )
}

export function codiconIcon(glyphName: string): Icon {
  const AdaptedIcon = ({ className }: { className?: string }): React.JSX.Element => (
    <Codicon aria-hidden className={cn('leading-none', className)} name={glyphName} size="1em" />
  )

  AdaptedIcon.displayName = `ZavorthCodicon(${glyphName})`
  return AdaptedIcon as unknown as Icon
}

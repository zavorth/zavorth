import type { ReactElement } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { cn } from '@/lib/utils'
import { titlebarIconSizeCss } from './titlebar'

export interface TitlebarIconProps {
  className?: string
  name: string
  size?: number | string
  spinning?: boolean
}

export function TitlebarIcon({
  className,
  name,
  size = titlebarIconSizeCss(),
  spinning
}: TitlebarIconProps): ReactElement {
  return (
    <Codicon
      className={cn('leading-none transition-transform', className)}
      name={name}
      size={size}
      spinning={spinning}
    />
  )
}

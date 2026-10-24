import { Codicon } from '@/components/ui/codicon'
import { cn } from '@/lib/utils'

import { titlebarIconSizeCss } from './titlebar'

export interface TitlebarIconProps {
  readonly className?: string
  readonly name: string
  readonly size?: number | string
  readonly spinning?: boolean
}

export function TitlebarIcon({
  className,
  name,
  size = titlebarIconSizeCss(),
  spinning
}: TitlebarIconProps) {
  return <Codicon className={cn('leading-none', className)} name={name} size={size} spinning={spinning} />
}

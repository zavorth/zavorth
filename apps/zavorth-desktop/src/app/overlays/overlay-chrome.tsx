import type { ButtonHTMLAttributes, ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface OverlayIconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly children: ReactNode
}

export function OverlayIconButton({
  children,
  className,
  type = 'button',
  ...restProps
}: OverlayIconButtonProps) {
  return (
    <Button
      className={cn('text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground', className)}
      size="icon-titlebar"
      type={type}
      variant="ghost"
      {...restProps}
    >
      {children}
    </Button>
  )
}

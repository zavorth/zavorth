import type { ButtonHTMLAttributes, ReactNode, ReactElement } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface OverlayIconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode
}

export function OverlayIconButton({
  children,
  className,
  type = 'button',
  ...props
}: OverlayIconButtonProps): ReactElement {
  return (
    <Button
      className={cn(
        'text-(--ui-text-tertiary) hover:bg-white/10 hover:text-foreground transition-all rounded-xl',
        className
      )}
      size="icon-titlebar"
      type={type}
      variant="ghost"
      {...props}
    >
      {children}
    </Button>
  )
}

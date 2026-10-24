'use client'

import { type ComponentPropsWithRef, forwardRef } from 'react'

import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export interface TooltipIconButtonProps extends ComponentPropsWithRef<typeof Button> {
  side?: 'top' | 'bottom' | 'left' | 'right'
  tooltip: string
}

export const TooltipIconButton = forwardRef<HTMLButtonElement, TooltipIconButtonProps>(
  ({ children, className, side = 'top', tooltip, ...buttonProps }, ref) => {
    return (
      <Tip label={tooltip} side={side}>
        <Button
          aria-label={tooltip}
          className={cn('aui-button-icon', className)}
          ref={ref}
          size="icon-xs"
          variant="ghost"
          {...buttonProps}
        >
          {children}
        </Button>
      </Tip>
    )
  }
)

TooltipIconButton.displayName = 'ZavorthTooltipIconButton'

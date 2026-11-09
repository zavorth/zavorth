import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'

import { cn } from '@/lib/utils'

const alertVariants = cva(
  'relative grid w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 gap-y-1.5 rounded-xl border bg-card/80 p-4 text-sm text-card-foreground shadow-sm backdrop-blur-md [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0',
  {
    defaultVariants: {
      variant: 'default'
    },
    variants: {
      variant: {
        default: 'border-white/10 bg-white/5',
        destructive: 'border-destructive/30 bg-destructive/10 text-destructive [&>svg]:text-destructive',
        success: 'border-primary/25 bg-primary/10 text-foreground [&>svg]:text-primary',
        warning: 'border-amber-500/30 bg-amber-500/10 text-foreground [&>svg]:text-amber-500'
      }
    }
  }
)

function Alert({ className, variant, ...props }: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div className={cn(alertVariants({ variant }), className)} data-slot="alert" role="alert" {...props} />
}

function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn('col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight text-foreground', className)}
      data-slot="alert-title"
      {...props}
    />
  )
}

function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'col-start-2 grid justify-items-start gap-1 text-muted-foreground [&_p]:leading-relaxed',
        className
      )}
      data-slot="alert-description"
      {...props}
    />
  )
}

export { Alert, AlertDescription, AlertTitle }

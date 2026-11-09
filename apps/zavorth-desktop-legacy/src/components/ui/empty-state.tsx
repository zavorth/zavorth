import { cn } from '@/lib/utils'

export interface EmptyStateProps {
  className?: string
  description?: string
  title: string
}

export function EmptyState({ className, description, title }: EmptyStateProps) {
  return (
    <div className={cn('grid min-h-48 place-items-center text-center p-6', className)}>
      <div className="max-w-md">
        <div className="text-sm font-medium text-foreground tracking-tight">{title}</div>
        {description && <div className="mt-1.5 text-xs text-muted-foreground leading-relaxed">{description}</div>}
      </div>
    </div>
  )
}

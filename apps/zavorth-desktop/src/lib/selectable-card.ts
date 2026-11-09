import { cn } from '@/lib/utils'

export interface SelectableCardState {
  active?: boolean
  prominent?: boolean
}

export function selectableCardClass({ active, prominent }: SelectableCardState): string {
  return cn(
    'rounded-2xl border transition-all duration-200',
    active
      ? 'border-primary/80 bg-primary/10 ring-2 ring-primary/25 shadow-md shadow-primary/10 backdrop-blur-xl'
      : prominent
        ? 'border-white/10 bg-background/80 shadow-sm backdrop-blur-md hover:bg-white/5 hover:border-white/20'
        : 'border-transparent bg-transparent text-(--ui-text-tertiary) hover:border-white/10 hover:bg-white/5 backdrop-blur-sm'
  )
}

import { cn } from '@/lib/utils'

export interface SelectableCardState {
  active?: boolean
  prominent?: boolean
}

export function selectableCardClass({ active, prominent }: SelectableCardState): string {
  if (active) {
    return cn(
      'rounded-lg border transition-colors',
      'border-primary bg-primary/[0.06] ring-2 ring-primary/20'
    )
  }

  if (prominent) {
    return cn(
      'rounded-lg border transition-colors',
      'border-(--ui-stroke-tertiary) bg-(--ui-bg-quinary) hover:bg-(--chrome-action-hover)'
    )
  }

  return cn(
    'rounded-lg border transition-colors',
    'border-transparent bg-transparent text-(--ui-text-tertiary) hover:border-(--ui-stroke-tertiary) hover:bg-(--ui-bg-quinary)'
  )
}

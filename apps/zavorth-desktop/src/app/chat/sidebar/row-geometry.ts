import { cn } from '@/lib/utils'

export const SIDEBAR_ROW_MIN_H = 'min-h-[1.625rem]' as const
export const SIDEBAR_ROW_PAD_X = 'pl-2 pr-2' as const
export const SIDEBAR_ROW_PAD_TRAIL = 'pr-2' as const
export const SIDEBAR_ROW_GAP = 'gap-1.5' as const

export const SIDEBAR_ROW_LEAD = 'grid size-3.5 shrink-0 place-items-center' as const

export const SIDEBAR_ROW_INSET = cn(
  SIDEBAR_ROW_PAD_X,
  SIDEBAR_ROW_GAP,
  'flex h-full min-w-0 items-center self-stretch py-0.5'
)

export const SIDEBAR_TRUNCATED_LEADING = 'leading-[1.35]' as const

export const SIDEBAR_ROW_LABEL = cn(
  'min-w-0 truncate text-[0.8125rem] text-(--ui-text-secondary)',
  SIDEBAR_TRUNCATED_LEADING
)

export const SIDEBAR_ROW_CARD_MIN_H = 'min-h-[3.375rem]' as const

export const SIDEBAR_LEAD_ICON_SIZE = '0.875rem' as const

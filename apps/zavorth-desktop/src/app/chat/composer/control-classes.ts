import { cn } from '@/lib/utils'

export const COMPOSER_CONTROL_BASE_CLASS = 'size-(--composer-control-size) shrink-0 rounded-md transition-colors'

export const ICON_BTN = COMPOSER_CONTROL_BASE_CLASS

export const GHOST_ICON_BTN = cn(
  COMPOSER_CONTROL_BASE_CLASS,
  'text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground active:scale-95'
)

export const PRIMARY_ICON_BTN = cn(
  'size-(--composer-control-primary-size,var(--composer-control-size)) shrink-0 rounded-full p-0 transition-transform active:scale-95',
  'bg-foreground text-background shadow-xs hover:bg-foreground/90',
  'disabled:bg-foreground/30 disabled:text-background disabled:opacity-100 disabled:pointer-events-none'
)

export const ACTIVE_ICON_BTN = cn(
  COMPOSER_CONTROL_BASE_CLASS,
  'bg-primary/10 text-primary shadow-xs hover:bg-primary/15 hover:text-primary active:scale-95'
)

export type TooltipPlacement = 'control' | 'left-rail' | 'right-rail' | 'row' | 'toolbar'

export const TOOLTIP_PLACEMENTS = {
  control: { align: 'center', side: 'top' },
  'left-rail': { align: 'center', side: 'right' },
  'right-rail': { align: 'center', side: 'left' },
  row: { align: 'center', side: 'right' },
  toolbar: { align: 'center', side: 'bottom' }
} as const

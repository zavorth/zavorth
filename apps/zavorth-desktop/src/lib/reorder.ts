import { triggerHaptic } from '@/lib/haptics'

export const REORDER_SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)'
export const REORDER_RAIL_DURATION_MS = 300

export const REORDER_RAIL_TRANSITION = {
  duration: REORDER_RAIL_DURATION_MS,
  easing: REORDER_SPRING
}

export const REORDER_RAIL_TRANSITION_CSS = `transform ${REORDER_RAIL_DURATION_MS}ms ${REORDER_SPRING}`
export const REORDER_DRAG_TRANSITION_CSS = `transform 200ms ${REORDER_SPRING}`

export const reorderStepHaptic = (): void => {
  triggerHaptic('selection')
}

export const reorderCommitHaptic = (): void => {
  triggerHaptic('success')
}

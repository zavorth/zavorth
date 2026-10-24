import type { Ledge } from './roam-geometry'

export type Rng = () => number

export type RoamMove = 'rest' | 'stroll' | 'hop'

export interface DwellRange {
  meanMs: number
  minMs: number
  maxMs: number
}

export const PAUSE_DWELL: DwellRange = { maxMs: 13000, meanMs: 4200, minMs: 1500 }
export const REST_CHANCE = 0.62
export const HOP_CHANCE = 0.2
const STROLL_MIN_FRACTION = 0.45
const STROLL_MIN_PX = 110
const STROLL_TOWARD_ROOM = 0.85

export function dwellMs({ meanMs, minMs, maxMs }: DwellRange, rng: Rng = Math.random): number {
  const uniformRandom = 1 - rng()
  return Math.min(maxMs, Math.max(minMs, -Math.log(uniformRandom) * meanMs))
}

export function chooseMove(canHop: boolean, rng: Rng = Math.random): RoamMove {
  if (rng() < REST_CHANCE) {
    return 'rest'
  }

  return canHop && rng() < HOP_CHANCE ? 'hop' : 'stroll'
}

export function pickStrollTarget(ledge: Ledge, fromX: number, rng: Rng = Math.random): number {
  const totalSpan = ledge.right - ledge.left

  if (totalSpan <= 4) {
    return ledge.left
  }

  const roomToLeft = fromX - ledge.left
  const roomToRight = ledge.right - fromX
  const shouldMoveRight = rng() < STROLL_TOWARD_ROOM === roomToRight >= roomToLeft
  const availableRoom = Math.max(0, shouldMoveRight ? roomToRight : roomToLeft)
  const minimumStepDistance = Math.min(availableRoom, Math.max(totalSpan * STROLL_MIN_FRACTION, STROLL_MIN_PX))
  const stepDistance = minimumStepDistance + rng() * Math.max(0, availableRoom - minimumStepDistance)

  return shouldMoveRight ? fromX + stepDistance : fromX - stepDistance
}

import type { Ledge } from './roam-geometry'

export type Rng = () => number

export type RoamMove = 'hop' | 'rest' | 'stroll'

export interface DwellRange {
  maxMs: number
  meanMs: number
  minMs: number
}

export const PAUSE_DWELL: DwellRange = { maxMs: 13000, meanMs: 4200, minMs: 1500 }
export const REST_CHANCE = 0.62
export const HOP_CHANCE = 0.2

const STROLL_MIN_FRACTION = 0.45
const STROLL_MIN_PX = 110
const STROLL_TOWARD_ROOM = 0.85

export function dwellMs({ maxMs, meanMs, minMs }: DwellRange, rng: Rng = Math.random): number {
  const uniform = 1 - rng()
  return Math.min(maxMs, Math.max(minMs, -Math.log(uniform) * meanMs))
}

export function chooseMove(canHop: boolean, rng: Rng = Math.random): RoamMove {
  if (rng() < REST_CHANCE) {
    return 'rest'
  }
  return canHop && rng() < HOP_CHANCE ? 'hop' : 'stroll'
}

export function pickStrollTarget(ledge: Ledge, fromX: number, rng: Rng = Math.random): number {
  const span = ledge.right - ledge.left
  if (span <= 4) {
    return ledge.left
  }

  const roomLeft = fromX - ledge.left
  const roomRight = ledge.right - fromX
  const goRight = rng() < STROLL_TOWARD_ROOM === roomRight >= roomLeft
  const room = Math.max(0, goRight ? roomRight : roomLeft)
  const minDist = Math.min(room, Math.max(span * STROLL_MIN_FRACTION, STROLL_MIN_PX))
  const distance = minDist + rng() * Math.max(0, room - minDist)

  return goRight ? fromX + distance : fromX - distance
}

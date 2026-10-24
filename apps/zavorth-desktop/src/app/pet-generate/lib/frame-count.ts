import type { PetInfo } from '@/store/pet'

const ANIMATION_ROW_ALIAS_MAP: Readonly<Record<string, string>> = {
  idle: 'idle',
  wave: 'wave',
  waving: 'wave',
  jump: 'jump',
  jumping: 'jump',
  run: 'run',
  running: 'run',
  'running-right': 'run',
  'running-left': 'run',
  failed: 'failed',
  review: 'review',
  waiting: 'waiting'
}

/**
 * Resolves the accurate animation frame count for a specified pet sprite row,
 * evaluating per-row overrides, state-level configurations, semantic aliases,
 * or global fallback counts.
 */
export function frameCountForRow(petMetadata: PetInfo, animationRow: string): number {
  const normalizedAlias = ANIMATION_ROW_ALIAS_MAP[animationRow]

  return (
    petMetadata.framesByRow?.[animationRow] ??
    petMetadata.framesByState?.[animationRow] ??
    (normalizedAlias ? petMetadata.framesByState?.[normalizedAlias] : undefined) ??
    petMetadata.framesPerState ??
    0
  )
}

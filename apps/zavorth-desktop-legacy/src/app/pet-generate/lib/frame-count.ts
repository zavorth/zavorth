import { type PetInfo } from '@/store/pet'

const ROW_ALIAS_TO_CANONICAL_FRAME_KEY: Record<string, string> = {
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

export function frameCountForRow(pet: PetInfo, row: string): number {
  const canonicalKey = ROW_ALIAS_TO_CANONICAL_FRAME_KEY[row]

  return (
    pet.framesByRow?.[row] ??
    pet.framesByState?.[row] ??
    (canonicalKey ? pet.framesByState?.[canonicalKey] : undefined) ??
    pet.framesPerState ??
    0
  )
}

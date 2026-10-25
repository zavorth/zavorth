import { useEffect, useState } from 'react'

import { PetSprite } from '@/components/pet/pet-sprite'
import { PetStarShower } from '@/components/pet/pet-star-shower'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { Loader2, PawPrint, RefreshCw } from '@/lib/icons'
import { isSubmitEnter } from '@/lib/ime'
import type { PetInfo } from '@/store/pet'

import { frameCountForRow } from '../lib/frame-count'

const PREVIEW_SPRITE_SCALE = 0.7
const PREVIEW_CYCLE_INTERVAL_MS = 1400

const CANDIDATE_PREVIEW_ROWS: readonly string[] = [
  'idle',
  'waving',
  'running-right',
  'running-left',
  'running',
  'review',
  'jumping',
  'failed',
  'waiting'
]

export interface HatchPreviewProps {
  readonly pet: PetInfo
  readonly adopting: boolean
  readonly error: string | null
  readonly onAdopt: (name: string) => void
  readonly onDiscard: () => void
}

export function HatchPreview({ pet, adopting, error, onAdopt, onDiscard }: HatchPreviewProps) {
  const { t } = useI18n()
  const copy = t.commandCenter.generatePet
  const [petCustomName, setPetCustomName] = useState('')
  const [currentCycleIndex, setCurrentCycleIndex] = useState(0)

  const availableRows = (pet.stateRows?.length ? pet.stateRows : CANDIDATE_PREVIEW_ROWS).filter(
    row => frameCountForRow(pet, row) > 0
  )

  const effectiveRows = availableRows.length > 0 ? availableRows : ['idle']
  const cyclingRowName = effectiveRows[currentCycleIndex % effectiveRows.length] ?? 'idle'

  useEffect(() => {
    const cycleTimer = setInterval(
      () => setCurrentCycleIndex(idx => (idx + 1) % effectiveRows.length),
      PREVIEW_CYCLE_INTERVAL_MS
    )
    return () => clearInterval(cycleTimer)
  }, [effectiveRows.length])

  useEffect(() => {
    setCurrentCycleIndex(0)
    setPetCustomName('')
  }, [pet.slug])

  const scaledPreviewMetadata: PetInfo = { ...pet, scale: PREVIEW_SPRITE_SCALE }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative flex aspect-[192/208] w-full items-center justify-center overflow-hidden rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-bg-quinary)">
        <div className="relative inline-block">
          <span aria-hidden className="pet-contact-shadow" />
          <div className="pet-reveal relative z-10">
            <PetSprite info={scaledPreviewMetadata} rowOverride={cyclingRowName} />
          </div>
        </div>
        <PetStarShower />
      </div>

      <Input
        autoFocus
        className="w-full"
        onChange={event => setPetCustomName(event.target.value)}
        onKeyDown={event => {
          if (isSubmitEnter(event)) {
            event.preventDefault()
            onAdopt(petCustomName)
          }
        }}
        placeholder={copy.namePlaceholder}
        value={petCustomName}
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex w-full items-center gap-1.5">
        <Button disabled={adopting} onClick={onDiscard} variant="ghost">
          <RefreshCw />
          {copy.startOver}
        </Button>
        <Button className="flex-1" disabled={adopting} onClick={() => onAdopt(petCustomName)}>
          {adopting ? <Loader2 className="animate-spin" /> : <PawPrint />}
          {copy.adopt}
        </Button>
      </div>
    </div>
  )
}

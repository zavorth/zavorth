import { useEffect, useState } from 'react'

import { PetSprite } from '@/components/pet/pet-sprite'
import { PetStarShower } from '@/components/pet/pet-star-shower'
import { PixelEggSprite } from '@/components/pet/pixel-egg-sprite'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { Loader2, PawPrint, RefreshCw } from '@/lib/icons'
import { isSubmitEnter } from '@/lib/ime'
import { type PetInfo } from '@/store/pet'

import { frameCountForRow } from '../lib/frame-count'

const PET_PREVIEW_SCALE_FACTOR = 0.7
const CYCLE_STATE_CADENCE_MS = 1400

const PREVIEW_TAXONOMY_ROWS = [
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
  pet: PetInfo
  adopting: boolean
  error: string | null
  onAdopt: (name: string) => void
  onDiscard: () => void
}

export function HatchPreview({ pet, adopting, error, onAdopt, onDiscard }: HatchPreviewProps) {
  const { t } = useI18n()
  const copy = t.commandCenter.generatePet
  const [petCustomName, setPetCustomName] = useState('')
  const [isEggHatched, setIsEggHatched] = useState(false)
  const [isCelebrationActive, setIsCelebrationActive] = useState(false)
  const [activeCycleIndex, setActiveCycleIndex] = useState(0)

  const viablePreviewRows = (pet.stateRows?.length ? pet.stateRows : PREVIEW_TAXONOMY_ROWS).filter(
    rowName => frameCountForRow(pet, rowName) > 0
  )

  const activeRowSequence = viablePreviewRows.length > 0 ? viablePreviewRows : ['idle']
  const currentRenderRow = activeRowSequence[activeCycleIndex % activeRowSequence.length] ?? 'idle'
  const supportsJumpAnimation = frameCountForRow(pet, 'jumping') > 0
  const effectiveRowOverride = isCelebrationActive && supportsJumpAnimation ? 'jumping' : currentRenderRow

  useEffect(() => {
    const timerId = setInterval(() => {
      setActiveCycleIndex(prev => (prev + 1) % activeRowSequence.length)
    }, CYCLE_STATE_CADENCE_MS)

    return () => clearInterval(timerId)
  }, [activeRowSequence.length])

  useEffect(() => {
    if (!isEggHatched) {
      return
    }

    setIsCelebrationActive(true)

    const timerId = setTimeout(() => {
      setIsCelebrationActive(false)
      setActiveCycleIndex(0)
    }, 2 * (pet.loopMs ?? 1100))

    return () => clearTimeout(timerId)
  }, [isEggHatched, pet.loopMs])

  useEffect(() => {
    setActiveCycleIndex(0)
    setPetCustomName('')
    setIsEggHatched(false)
    setIsCelebrationActive(false)
  }, [pet.slug])

  const previewConfiguration: PetInfo = { ...pet, scale: PET_PREVIEW_SCALE_FACTOR }

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="relative flex aspect-[192/208] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-background/80 shadow-lg backdrop-blur-xl">
        {isEggHatched ? (
          <>
            <div className="relative inline-block">
              <span aria-hidden className="pet-contact-shadow" />
              <div className="pet-reveal relative z-10">
                <PetSprite info={previewConfiguration} rowOverride={effectiveRowOverride} />
              </div>
            </div>
            <PetStarShower />
          </>
        ) : (
          <PixelEggSprite
            mode="hatch"
            onDone={() => {
              setIsEggHatched(true)
              triggerHaptic('crisp')
            }}
            size={150}
          />
        )}
      </div>

      <Input
        autoFocus
        className="w-full rounded-xl border border-white/10 bg-background/60 shadow-sm backdrop-blur-md"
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

      {error ? (
        <Alert className="rounded-xl border border-red-500/20 bg-red-500/10 backdrop-blur-md" variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex w-full items-center gap-2">
        <Button
          className="rounded-xl border border-white/10"
          disabled={adopting}
          onClick={onDiscard}
          variant="ghost"
        >
          <RefreshCw />
          {copy.startOver}
        </Button>
        <Button
          className="flex-1 rounded-xl bg-primary shadow-md hover:bg-primary/90"
          disabled={adopting}
          onClick={() => onAdopt(petCustomName)}
        >
          {adopting ? <Loader2 className="animate-spin" /> : <PawPrint />}
          {copy.adopt}
        </Button>
      </div>
    </div>
  )
}

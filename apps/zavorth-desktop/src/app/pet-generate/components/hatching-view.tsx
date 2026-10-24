import { PetEggHatch } from '@/components/pet/pet-egg-hatch'
import { useI18n } from '@/i18n'
import { cancelHatch, type PetHatchStage } from '@/store/pet-generate'

export interface HatchingViewProps {
  readonly stage: PetHatchStage | null
}

export function HatchingView({ stage }: HatchingViewProps) {
  const { t } = useI18n()
  const copy = t.commandCenter.generatePet

  const resolveStageSubtitle = (): string => {
    if (!stage) {
      return copy.hatchingSub
    }

    if (stage.phase === 'row') {
      return copy.hatchRow(stage.state ?? '', stage.done ?? 0, stage.total ?? 0)
    }

    if (stage.phase === 'compose') {
      return copy.hatchComposing
    }

    return copy.hatchSaving
  }

  return (
    <PetEggHatch
      cancelLabel={t.common.cancel}
      onCancel={cancelHatch}
      subtitle={resolveStageSubtitle()}
    />
  )
}

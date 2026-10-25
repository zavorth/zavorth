import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useI18n } from '@/i18n'
import { Loader2 } from '@/lib/icons'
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

  const isDeterminate = typeof stage?.done === 'number' && typeof stage?.total === 'number' && stage.total > 0
  const progressRatio = isDeterminate ? (stage!.done! / stage!.total!) : 0

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-8">
      <div className="flex flex-col items-center gap-2">
        <Loader2 className="h-10 w-10 animate-spin text-(--ui-accent)" />
        <p className="text-center text-sm font-medium text-(--ui-text-primary)">
          {resolveStageSubtitle()}
        </p>
      </div>

      <div className="w-48">
        <Progress
          animated
          aria-label="Generation progress"
          className="bg-[color-mix(in_srgb,var(--ui-accent)_15%,transparent)]"
          fillClassName="bg-(--ui-accent)"
          indeterminate={!isDeterminate}
          size="sm"
          value={progressRatio}
        />
      </div>

      <Button onClick={cancelHatch} size="xs" variant="text">
        {t.common.cancel}
      </Button>
    </div>
  )
}

import { PixelEggSprite } from '@/components/pet/pixel-egg-sprite'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'

interface PetEggHatchProps {
  subtitle?: string
  onCancel?: () => void
  cancelLabel?: string
}

export function PetProgress({ done, total }: { done?: number; total?: number }) {
  const isDeterminate = typeof done === 'number' && typeof total === 'number' && total > 0

  return (
    <Progress
      animated
      aria-label="Hatching progress"
      className="bg-[color-mix(in_srgb,var(--ui-accent)_15%,transparent)]"
      fillClassName="bg-(--ui-accent)"
      indeterminate={!isDeterminate}
      size="sm"
      value={isDeterminate ? done / total : 0}
    />
  )
}

export function PetEggHatch({ subtitle, onCancel, cancelLabel }: PetEggHatchProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3">
      <div className="flex flex-col items-center">
        <PixelEggSprite mode="bounce" size={88} />
        <span className="pet-egg-shadow" style={{ marginTop: '-0.55rem' }} />
      </div>

      {subtitle && (
        <p className="shimmer shimmer-color-primary whitespace-nowrap text-center text-[length:var(--conversation-caption-font-size)] leading-snug text-(--ui-text-tertiary)">
          {subtitle}
        </p>
      )}

      {onCancel && (
        <Button onClick={onCancel} size="xs" variant="text">
          {cancelLabel ?? 'Cancel'}
        </Button>
      )}
    </div>
  )
}

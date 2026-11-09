import { PixelEggSprite } from '@/components/pet/pixel-egg-sprite'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { PawPrint } from '@/lib/icons'
import { selectableCardClass } from '@/lib/selectable-card'
import { cn } from '@/lib/utils'

const MAX_DRAFT_VARIANTS = 4

export interface DraftGridProps {
  drafts: { index: number; dataUri: string }[]
  generating: boolean
  hasDrafts: boolean
  onCancel: () => void
  onHatch: () => void
  onRemix: (draft: { index: number; dataUri: string }) => void
  onSelect: (index: number) => void
  selected: number | null
}

export function DraftGrid({
  drafts,
  generating,
  hasDrafts,
  onCancel,
  onHatch,
  onRemix,
  onSelect,
  selected
}: DraftGridProps) {
  const { t } = useI18n()
  const copy = t.commandCenter.generatePet

  const candidateSlots = generating
    ? Array.from({ length: MAX_DRAFT_VARIANTS }, (_, slotIdx) => drafts.find(d => d.index === slotIdx) ?? null)
    : drafts

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
        <span className={cn(generating && 'shimmer shimmer-color-primary opacity-40', !generating && 'invisible')}>
          {copy.generating}
        </span>
        <span className="tabular-nums">
          {Math.min(drafts.length, MAX_DRAFT_VARIANTS)}/{MAX_DRAFT_VARIANTS}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {candidateSlots.map((item, index) => {
          const isSelected = item != null && selected === item.index

          return (
            <div className="group relative aspect-[192/208]" key={item ? `draft-${item.index}` : `slot-${index}`}>
              <button
                className={cn(
                  'absolute inset-0 flex items-center justify-center overflow-hidden rounded-2xl border border-white/10 backdrop-blur-md',
                  selectableCardClass({ active: isSelected, prominent: true })
                )}
                disabled={item == null}
                onClick={() => item != null && onSelect(item.index)}
                type="button"
              >
                {item != null ? (
                  <img
                    alt=""
                    className="pet-reveal size-full object-contain p-1.5"
                    draggable={false}
                    src={item.dataUri}
                  />
                ) : (
                  <div className="relative z-10 flex flex-col items-center">
                    <PixelEggSprite index={index} mode="bounce" size={48} />
                    <span className="pet-egg-shadow pet-egg-shadow--sm" style={{ marginTop: '-0.3rem' }} />
                  </div>
                )}
              </button>

              {item != null && !generating ? (
                <Tip label={copy.remix}>
                  <Button
                    aria-label={copy.remix}
                    className={cn(
                      'absolute right-1 top-1 z-20',
                      'text-(--ui-text-tertiary) opacity-10 transition-opacity',
                      'hover:bg-transparent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100'
                    )}
                    onClick={event => {
                      event.stopPropagation()
                      onRemix(item)
                    }}
                    size="icon-xs"
                    type="button"
                    variant="ghost"
                  >
                    <Codicon name="git-branch" size={12} />
                  </Button>
                </Tip>
              ) : null}
            </div>
          )
        })}
      </div>

      <Button className="self-center" onClick={onCancel} size="xs" variant="text">
        {t.common.cancel}
      </Button>

      {hasDrafts ? (
        <Button className="w-full rounded-xl bg-primary shadow-md hover:bg-primary/90" disabled={selected === null} onClick={onHatch}>
          <PawPrint />
          {copy.hatch}
        </Button>
      ) : null}
    </div>
  )
}

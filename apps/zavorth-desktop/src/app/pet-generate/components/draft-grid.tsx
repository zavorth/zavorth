import { PixelEggSprite } from '@/components/pet/pixel-egg-sprite'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { PawPrint } from '@/lib/icons'
import { selectableCardClass } from '@/lib/selectable-card'
import { cn } from '@/lib/utils'

const CONCURRENT_DRAFT_VARIANTS = 4

export interface PetDraftEntry {
  readonly index: number
  readonly dataUri: string
}

export interface DraftGridProps {
  readonly drafts: readonly PetDraftEntry[]
  readonly generating: boolean
  readonly hasDrafts: boolean
  readonly onCancel: () => void
  readonly onHatch: () => void
  readonly onRemix: (draft: PetDraftEntry) => void
  readonly onSelect: (index: number) => void
  readonly selected: number | null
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

  const draftSlots = generating
    ? Array.from(
        { length: CONCURRENT_DRAFT_VARIANTS },
        (_, idx) => drafts.find(draft => draft.index === idx) ?? null
      )
    : drafts

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
        <span
          className={cn(
            generating && 'shimmer shimmer-color-primary opacity-40',
            !generating && 'invisible'
          )}
        >
          {copy.generating}
        </span>
        <span className="tabular-nums">
          {Math.min(drafts.length, CONCURRENT_DRAFT_VARIANTS)}/{CONCURRENT_DRAFT_VARIANTS}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {draftSlots.map((draft, idx) => {
          const isSlotSelected = draft != null && selected === draft.index

          return (
            <div
              className="group relative aspect-[192/208]"
              key={draft ? `draft-${draft.index}` : `incubating-${idx}`}
            >
              <button
                className={cn(
                  'absolute inset-0 flex items-center justify-center overflow-hidden',
                  selectableCardClass({ active: isSlotSelected, prominent: true })
                )}
                disabled={draft == null}
                onClick={() => draft != null && onSelect(draft.index)}
                type="button"
              >
                {draft != null ? (
                  <img
                    alt=""
                    className="pet-reveal size-full object-contain p-1.5"
                    draggable={false}
                    src={draft.dataUri}
                  />
                ) : (
                  <div className="relative z-10 flex flex-col items-center">
                    <PixelEggSprite index={idx} mode="bounce" size={48} />
                    <span className="pet-egg-shadow pet-egg-shadow--sm" style={{ marginTop: '-0.3rem' }} />
                  </div>
                )}
              </button>

              {draft != null && !generating && (
                <Tip label={copy.remix}>
                  <Button
                    aria-label={copy.remix}
                    className={cn(
                      'absolute right-1 top-1 z-20',
                      'text-(--ui-text-tertiary) opacity-10 transition',
                      'hover:bg-transparent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100'
                    )}
                    onClick={event => {
                      event.stopPropagation()
                      onRemix(draft)
                    }}
                    size="icon-xs"
                    type="button"
                    variant="ghost"
                  >
                    <Codicon name="git-branch" size={12} />
                  </Button>
                </Tip>
              )}
            </div>
          )
        })}
      </div>

      <Button className="self-center" onClick={onCancel} size="xs" variant="text">
        {t.common.cancel}
      </Button>
      {hasDrafts && (
        <Button className="w-full" disabled={selected === null} onClick={onHatch}>
          <PawPrint />
          {copy.hatch}
        </Button>
      )}
    </div>
  )
}

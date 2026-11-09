import { Codicon } from '@/components/ui/codicon'
import { ColorSwatches } from '@/components/ui/color-swatches'
import { Tip } from '@/components/ui/tooltip'
import { PROFILE_SWATCHES } from '@/lib/profile-color'
import { cn } from '@/lib/utils'

export const PROJECT_ICONS = [
  'folder-library',
  'repo',
  'rocket',
  'beaker',
  'flame',
  'star-full',
  'heart',
  'zap',
  'target',
  'lightbulb',
  'tools',
  'device-desktop',
  'device-mobile',
  'terminal',
  'dashboard',
  'globe',
  'broadcast',
  'cloud',
  'database',
  'package',
  'book',
  'organization',
  'bug',
  'shield',
  'key',
  'gift',
  'telescope',
  'home'
]

export interface ProjectAppearancePickerProps {
  color: null | string
  icon: null | string
  noColorLabel: string
  onColor: (color: null | string) => void
  onIcon: (icon: null | string) => void
}

export function ProjectAppearancePicker({ color, icon, noColorLabel, onColor, onIcon }: ProjectAppearancePickerProps) {
  return (
    <>
      <ColorSwatches
        clearIcon="circle-slash"
        clearLabel={noColorLabel}
        onChange={onColor}
        swatches={PROFILE_SWATCHES}
        value={color ?? null}
      />
      <div className="mt-2 grid grid-cols-6 gap-1.5">
        {PROJECT_ICONS.map(glyphName => (
          <Tip key={glyphName} label={glyphName}>
            <button
              aria-label={glyphName}
              className={cn(
                'grid aspect-square place-items-center rounded-lg border border-white/5 text-(--ui-text-tertiary) transition-colors hover:bg-white/10',
                icon === glyphName && 'border-white/20 bg-white/15 text-foreground shadow-sm'
              )}
              onClick={() => onIcon(icon === glyphName ? null : glyphName)}
              style={icon === glyphName && color ? { color } : undefined}
              type="button"
            >
              <Codicon name={glyphName} size="0.8125rem" />
            </button>
          </Tip>
        ))}
      </div>
    </>
  )
}

import type { ReactElement } from 'react'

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
] as const

interface ProjectAppearancePickerProps {
  color: null | string
  icon: null | string
  noColorLabel: string
  onColor: (color: null | string) => void
  onIcon: (icon: null | string) => void
}

export function ProjectAppearancePicker({
  color,
  icon,
  noColorLabel,
  onColor,
  onIcon
}: ProjectAppearancePickerProps): ReactElement {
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
        {PROJECT_ICONS.map(iconName => (
          <Tip key={iconName} label={iconName}>
            <button
              aria-label={iconName}
              className={cn(
                'grid aspect-square place-items-center rounded-md text-(--ui-text-tertiary) transition hover:bg-(--ui-control-hover-background)',
                icon === iconName && 'bg-(--ui-control-active-background) text-foreground'
              )}
              onClick={() => onIcon(icon === iconName ? null : iconName)}
              style={icon === iconName && color ? { color } : undefined}
              type="button"
            >
              <Codicon name={iconName} size="0.8125rem" />
            </button>
          </Tip>
        ))}
      </div>
    </>
  )
}

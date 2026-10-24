import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { $profiles, normalizeProfileKey, refreshProfiles } from '@/store/profile'
import {
  $settingsScopeEditsNonDefault,
  $settingsScopeOverride,
  $settingsScopeProfile,
  setSettingsScope
} from '@/store/settings-scope'

export interface ScopeChipProps {
  readonly active: boolean
  readonly label: string
  readonly onSelect: () => void
}

export function ScopeChip({ active, label, onSelect }: ScopeChipProps) {
  return (
    <button
      className={cn(
        'rounded-full border px-3 py-1 text-[length:var(--conversation-caption-font-size)] transition',
        active
          ? 'border-(--ui-stroke-secondary) bg-(--ui-bg-tertiary) text-(--ui-text-primary)'
          : 'border-(--ui-stroke-tertiary) bg-(--ui-bg-quinary) text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover)'
      )}
      onClick={onSelect}
      type="button"
    >
      {label}
    </button>
  )
}

export function SettingsProfileScope({ className }: { className?: string }) {
  const { t } = useI18n()
  const scopeStrings = t.settings.profileScope
  const activeOverride = useStore($settingsScopeOverride)
  const currentProfile = useStore($settingsScopeProfile)
  const isEditingNonDefault = useStore($settingsScopeEditsNonDefault)
  const profileList = useStore($profiles)

  useEffect(() => {
    void refreshProfiles().catch(() => undefined)
  }, [])

  if (profileList.length < 2) {
    return null
  }

  const showProfileBanner = activeOverride !== null || isEditingNonDefault

  return (
    <div className={cn('grid gap-2', className)}>
      <div className="text-[length:var(--conversation-caption-font-size)] font-medium text-(--ui-text-secondary)">
        {scopeStrings.appliesTo}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {profileList.map(profile => (
          <ScopeChip
            active={normalizeProfileKey(profile.name) === currentProfile}
            key={profile.name}
            label={profile.name}
            onSelect={() => setSettingsScope(profile.name)}
          />
        ))}
      </div>
      {showProfileBanner ? (
        <p
          className={cn(
            'text-[length:var(--conversation-caption-font-size)] leading-(--conversation-caption-line-height)',
            isEditingNonDefault ? 'font-medium text-(--ui-accent)' : 'text-(--ui-text-tertiary)'
          )}
          data-scope-loud={isEditingNonDefault ? 'true' : undefined}
          role="status"
        >
          {scopeStrings.editsProfile(currentProfile)}
        </p>
      ) : null}
    </div>
  )
}

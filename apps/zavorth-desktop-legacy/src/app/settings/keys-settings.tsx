import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { useI18n } from '@/i18n'
import { $settingsRequestProfile } from '@/store/settings-scope'
import { CredentialKeyCard, credentialPlaceholder, credentialRowLabel } from './credential-key-ui'
import { useEnvCredentials } from './env-credentials'
import { asText } from './helpers'
import { SettingsContent, SettingsSkeleton } from './primitives'
import { SettingsProfileScope } from './profile-scope'
import { useDeepLinkHighlight } from './use-deep-link-highlight'

export const KEYS_VIEWS = ['tools', 'settings'] as const

export type KeysView = (typeof KEYS_VIEWS)[number]

const VIEW_CATEGORIES: Record<KeysView, readonly string[]> = {
  settings: ['setting', 'messaging'],
  tools: ['tool']
}

const buildCredentialElementId = (key: string) => `credential-key-${key}`

export interface KeysSettingsProps {
  view: KeysView
}

export function KeysSettings({ view }: KeysSettingsProps): ReactElement {
  const { t } = useI18n()
  const activeProfileScope = useStore($settingsRequestProfile)
  const { rowProps, vars: environmentVars } = useEnvCredentials(activeProfileScope)
  const [activeExpandedKey, setActiveExpandedKey] = useState<null | string>(null)

  useEffect(() => {
    setActiveExpandedKey(null)
  }, [activeProfileScope, view])

  const categorizedEntries = useMemo(() => {
    if (!environmentVars) {
      return []
    }

    const permittedCategories = VIEW_CATEGORIES[view]

    return Object.entries(environmentVars)
      .filter(([, meta]) => !meta.channel_managed && permittedCategories.includes(asText(meta.category)))
      .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
  }, [environmentVars, view])

  const availableKeySet = useMemo(
    () => new Set(categorizedEntries.map(([key]) => key)),
    [categorizedEntries]
  )

  const handleDeepLinkResolution = useCallback((key: string) => {
    setActiveExpandedKey(key)
  }, [])

  const isDeepLinkCandidateReady = useCallback(
    (key: string) => availableKeySet.has(key),
    [availableKeySet]
  )

  useDeepLinkHighlight({
    elementId: buildCredentialElementId,
    onResolve: handleDeepLinkResolution,
    param: 'key',
    ready: isDeepLinkCandidateReady
  })

  if (!environmentVars) {
    return <SettingsSkeleton sections={[{ rows: 5 }]} />
  }

  return (
    <SettingsContent>
      <SettingsProfileScope className="mb-5" />
      {categorizedEntries.length > 0 ? (
        <div className="grid gap-2">
          {categorizedEntries.map(([key, info]) => {
            const label = credentialRowLabel(key, info)

            return (
              <div
                className="scroll-mt-6 rounded-2xl border border-white/10 bg-background/80 backdrop-blur-xl transition-all shadow-sm"
                id={buildCredentialElementId(key)}
                key={key}
              >
                <CredentialKeyCard
                  expanded={activeExpandedKey === key}
                  info={info}
                  label={label}
                  onExpand={() => setActiveExpandedKey(key)}
                  onToggle={() =>
                    setActiveExpandedKey(current => (current === key ? null : key))
                  }
                  placeholder={credentialPlaceholder(key, info, label)}
                  rowProps={rowProps}
                  varKey={key}
                />
              </div>
            )
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/15 bg-background/40 backdrop-blur-md px-4 py-8 text-center text-[length:var(--conversation-caption-font-size)] text-muted-foreground">
          {t.settings.keys.empty}
        </div>
      )}
    </SettingsContent>
  )
}

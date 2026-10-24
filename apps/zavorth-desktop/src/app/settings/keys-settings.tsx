import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useMemo, useState } from 'react'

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

export interface KeysSettingsProps {
  readonly view: KeysView
}

const CATEGORIES_BY_VIEW: Readonly<Record<KeysView, readonly string[]>> = {
  settings: ['setting', 'messaging'],
  tools: ['tool']
}

function buildCredentialElementId(variableName: string): string {
  return `credential-key-${variableName}`
}

export function KeysSettings({ view }: KeysSettingsProps) {
  const { t } = useI18n()
  const targetedProfile = useStore($settingsRequestProfile)
  const { rowProps, vars: credentialEntries } = useEnvCredentials(targetedProfile)
  const [activeExpandedKey, setActiveExpandedKey] = useState<string | null>(null)

  useEffect(() => {
    setActiveExpandedKey(null)
  }, [targetedProfile, view])

  const visibleEntries = useMemo(() => {
    if (!credentialEntries) {
      return []
    }

    const targetCategories = CATEGORIES_BY_VIEW[view]

    return Object.entries(credentialEntries)
      .filter(([, meta]) => !meta.channel_managed && targetCategories.includes(asText(meta.category)))
      .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
  }, [credentialEntries, view])

  const availableKeySet = useMemo(() => new Set(visibleEntries.map(([key]) => key)), [visibleEntries])

  const handleResolveDeepLink = useCallback((matchedKey: string) => {
    setActiveExpandedKey(matchedKey)
  }, [])

  const checkDeepLinkReadiness = useCallback(
    (keyCandidate: string) => availableKeySet.has(keyCandidate),
    [availableKeySet]
  )

  useDeepLinkHighlight({
    elementId: buildCredentialElementId,
    onResolve: handleResolveDeepLink,
    param: 'key',
    ready: checkDeepLinkReadiness
  })

  if (!credentialEntries) {
    return <SettingsSkeleton sections={[{ rows: 5 }]} />
  }

  return (
    <SettingsContent>
      <SettingsProfileScope className="mb-5" />
      {visibleEntries.length > 0 ? (
        <div className="grid gap-2">
          {visibleEntries.map(([variableKey, variableInfo]) => {
            const displayedLabel = credentialRowLabel(variableKey, variableInfo)

            return (
              <div
                className="scroll-mt-6 rounded-[6px]"
                id={buildCredentialElementId(variableKey)}
                key={variableKey}
              >
                <CredentialKeyCard
                  expanded={activeExpandedKey === variableKey}
                  info={variableInfo}
                  label={displayedLabel}
                  onExpand={() => setActiveExpandedKey(variableKey)}
                  onToggle={() =>
                    setActiveExpandedKey(previous => (previous === variableKey ? null : variableKey))
                  }
                  placeholder={credentialPlaceholder(variableKey, variableInfo, displayedLabel)}
                  rowProps={rowProps}
                  varKey={variableKey}
                />
              </div>
            )
          })}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-(--ui-stroke-tertiary) px-4 py-8 text-center text-[length:var(--conversation-caption-font-size)] text-muted-foreground">
          {t.settings.keys.empty}
        </div>
      )}
    </SettingsContent>
  )
}

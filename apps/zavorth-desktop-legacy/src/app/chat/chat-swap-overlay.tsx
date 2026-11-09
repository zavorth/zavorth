import { useEffect, useState } from 'react'

import { useOnboardingChatActive } from '@/components/onboarding-chat/assembly'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

export interface ChatSwapOverlayProps {
  profile: string | null
}

export function ChatSwapOverlay({ profile }: ChatSwapOverlayProps) {
  const { t } = useI18n()
  const isOnboardingActive = useOnboardingChatActive()
  const [persistedProfileName, setPersistedProfileName] = useState<string | null>(profile)

  useEffect(() => {
    if (profile) {
      setPersistedProfileName(profile)
    }
  }, [profile])

  if (isOnboardingActive) {
    return null
  }

  const isVisible = Boolean(profile)

  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 z-50 flex items-center justify-center transition-opacity duration-200 ease-out',
        isVisible ? 'opacity-100' : 'opacity-0'
      )}
    >
      <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-background/85 px-4 py-2.5 font-mono text-[0.8125rem] text-foreground shadow-2xl backdrop-blur-2xl">
        <GlyphSpinner
          className="w-3 justify-start text-(--ui-accent)"
          paused={!profile}
          spinner="braille"
        />
        <span>{t.composer.wakingProfile(persistedProfileName ?? '')}</span>
      </div>
    </div>
  )
}

export interface ChatSyncBadgeProps {
  profile: string | null
}

export function ChatSyncBadge({ profile }: ChatSyncBadgeProps) {
  const { t } = useI18n()

  if (!profile) {
    return null
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute right-3 top-2 z-30 flex items-center gap-1.5 rounded-full border border-white/10 bg-background/85 px-2.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground shadow-md backdrop-blur-xl"
    >
      <GlyphSpinner className="w-3 justify-start text-(--ui-accent)" spinner="braille" />
      <span>{t.desktop.hydrationSyncing(profile)}</span>
    </div>
  )
}

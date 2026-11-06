import { useState } from 'react'

import { CardFrame, type CardProps, useCardCommit } from '@/components/onboarding-chat/cards/frame'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export interface ProfileCardOption {
  id: string
  label: string
  audience: string
  summary: string
  dailyMode: 'personal' | 'governed'
  detailMode: 'simple' | 'advanced'
  autonomy: string
}

export const CANONICAL_PROFILES: ProfileCardOption[] = [
  {
    id: 'personal',
    label: 'Personal',
    audience: 'Daily users who want a fast, autonomous agent for routine tasks, messages, files and reminders.',
    summary: 'Maximum autonomy with plain language. Applies improvements instantly.',
    dailyMode: 'personal',
    detailMode: 'simple',
    autonomy: 'Full Autonomy'
  },
  {
    id: 'creator',
    label: 'Creator',
    audience: 'People creating content, pages, posts, scripts, research notes and lightweight automations.',
    summary: 'Research, draft, polish and publish-ready preparation with clear source boundaries.',
    dailyMode: 'personal',
    detailMode: 'simple',
    autonomy: 'Balanced'
  },
  {
    id: 'developer',
    label: 'Developer',
    audience: 'Developers, solo builders and vibe coders working with repositories, tests, patches and local tools.',
    summary: 'Code-aware assistance with repo review, subagents, tests, diffs, receipts and guarded execution.',
    dailyMode: 'personal',
    detailMode: 'advanced',
    autonomy: 'Advanced'
  },
  {
    id: 'business',
    label: 'Business',
    audience: 'Teams and companies that need approvals, audit trails, policy, receipts and operational evidence.',
    summary: 'Audit-heavy operation with stricter approvals, business-safe wording and evidence-first outputs.',
    dailyMode: 'governed',
    detailMode: 'advanced',
    autonomy: 'Business'
  },
  {
    id: 'power',
    label: 'Power',
    audience: 'Advanced operators who want maximum runtime visibility without bypassing governance.',
    summary: 'Full-depth operation with providers, channels, subagents, scheduler and device control visible.',
    dailyMode: 'governed',
    detailMode: 'advanced',
    autonomy: 'Advanced'
  }
]

export function ProfileCard({ locked }: CardProps) {
  const { commit, done } = useCardCommit('profile')
  const [selected, setSelected] = useState<string>('developer')

  const active = CANONICAL_PROFILES.find(p => p.id === selected) ?? CANONICAL_PROFILES[0]

  const handleChoose = () => {
    commit(`profile:${active.id}`)
  }

  return (
    <CardFrame
      continueLabel={`Continue with ${active.label}`}
      done={done}
      locked={locked}
      onContinue={handleChoose}
    >
      <div className="grid gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Select Your Experience Profile
        </span>
        <div className="grid gap-1.5">
          {CANONICAL_PROFILES.map(profile => {
            const isSelected = profile.id === selected

            return (
              <button
                className={cn(
                  'flex w-full flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-all',
                  isSelected
                    ? 'border-primary bg-primary/[0.08] ring-1 ring-primary/30 shadow-xs'
                    : 'border-border/60 bg-background/50 hover:border-border hover:bg-muted/40'
                )}
                disabled={done || locked}
                key={profile.id}
                onClick={() => setSelected(profile.id)}
                type="button"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{profile.label}</span>
                  <div className="flex items-center gap-1.5">
                    <Badge size="xs" variant={profile.dailyMode === 'personal' ? 'default' : 'secondary'}>
                      {profile.dailyMode}
                    </Badge>
                    <Badge size="xs" variant="outline">
                      {profile.autonomy}
                    </Badge>
                  </div>
                </div>
                <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {profile.summary}
                </p>
              </button>
            )
          })}
        </div>
      </div>
    </CardFrame>
  )
}

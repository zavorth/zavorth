import { useState } from 'react'

import { CardFrame, type CardProps, useCardCommit } from '@/components/onboarding-chat/cards/frame'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export interface ProfileCardOption {
  id: string
  label: string
  tag: string
  summary: string
}

export const CANONICAL_PROFILES: ProfileCardOption[] = [
  {
    id: 'personal',
    label: 'Personal',
    tag: 'Everyday',
    summary: 'A fast, autonomous daily assistant for messaging, documents, reminders, and low-friction routine tasks.'
  },
  {
    id: 'creator',
    label: 'Creator',
    tag: 'Creative',
    summary: 'Drafting, research notes, script polish, and publication-ready content with clear source boundaries.'
  },
  {
    id: 'developer',
    label: 'Developer',
    tag: 'Code & Tools',
    summary: 'Assistance across repositories, code reviews, test runs, diff inspections, subagents, and local CLI tools.'
  },
  {
    id: 'business',
    label: 'Business',
    tag: 'Operations',
    summary: 'Team workflows requiring audit trails, policy evidence, operational receipts, and structured approvals.'
  },
  {
    id: 'power',
    label: 'Power',
    tag: 'Full Depth',
    summary: 'Full runtime control with live provider meshes, multi-channel gateways, and daemon orchestration.'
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
      <div className="grid gap-2.5">
        <span className="text-xs font-medium text-muted-foreground">
          Choose how you plan to use Zavorth
        </span>
        <div className="grid gap-1.5">
          {CANONICAL_PROFILES.map(profile => {
            const isSelected = profile.id === selected

            return (
              <button
                className={cn(
                  'flex w-full flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-all',
                  isSelected
                    ? 'border-primary/50 bg-primary/[0.04] ring-1 ring-primary/20 shadow-xs'
                    : 'border-border/60 bg-background/50 hover:border-border hover:bg-muted/30'
                )}
                disabled={done || locked}
                key={profile.id}
                onClick={() => setSelected(profile.id)}
                type="button"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">{profile.label}</span>
                  <Badge size="xs" variant="outline">
                    {profile.tag}
                  </Badge>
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

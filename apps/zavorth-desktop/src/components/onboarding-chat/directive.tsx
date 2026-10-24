import { useEffect } from 'react'

import { FirstBuildCard, HandoffCard, ProgressCard } from '@/components/onboarding-chat/cards/build'
import type { CardProps } from '@/components/onboarding-chat/cards/frame'
import { ConnectorsCard, LayoutCard, LookCard } from '@/components/onboarding-chat/cards/setup'
import { $onboardingAnswers, setOnboardingAnswers } from '@/store/onboarding-answers'

type AnswerField = 'name' | 'context'

const DIRECTIVE_DATA_FIELDS = new Map<string, AnswerField>([
  ['name', 'name'],
  ['working', 'context']
])

const DIRECTIVE_CARD_REGISTRY = new Map<string, (props: CardProps) => React.ReactNode>([
  ['connectors', ConnectorsCard],
  ['first', FirstBuildCard],
  ['handoff', HandoffCard],
  ['layout', LayoutCard],
  ['look', LookCard],
  ['progress', ProgressCard]
])

function DataDirective({ field, value }: { field: AnswerField; value: string }) {
  useEffect(() => {
    if (!value || $onboardingAnswers.get()[field] === value) {
      return
    }

    setOnboardingAnswers({ [field]: value })
  }, [field, value])

  return null
}

export function OnboardingChatDirective({ attrs, streaming }: { attrs: Record<string, string>; streaming: boolean }) {
  const currentStep = attrs.step ?? ''
  const targetField = DIRECTIVE_DATA_FIELDS.get(currentStep)

  if (targetField) {
    return <DataDirective field={targetField} value={(attrs.value ?? '').trim()} />
  }

  const MatchedCard = DIRECTIVE_CARD_REGISTRY.get(currentStep)
  return MatchedCard ? <MatchedCard attrs={attrs} locked={streaming} /> : null
}

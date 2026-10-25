import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { takeGuideShape } from '@/components/onboarding-chat/assembly'
import { $introReveal } from '@/store/intro-reveal'
import { $onboardingGate, runGuideKickoff } from '@/store/onboarding-gate'

interface OnboardingChatGateProps {
  enabled: boolean
  onKickoff: () => Promise<boolean>
  requestGateway?: unknown
}

export function OnboardingChatGate({ enabled, onKickoff }: OnboardingChatGateProps) {
  const gateState = useStore($onboardingGate)
  const introState = useStore($introReveal)

  useEffect(() => {
    if (gateState.guideQueued && introState.phase === 'hidden') {
      takeGuideShape()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (enabled && gateState.guideQueued && introState.phase === 'hidden') {
      void runGuideKickoff(onKickoff)
    }
  }, [enabled, gateState.guideQueued, introState.phase, onKickoff])

  return null
}

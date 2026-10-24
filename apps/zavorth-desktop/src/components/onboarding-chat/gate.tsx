import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { takeGuideShape } from '@/components/onboarding-chat/assembly'
import { isOnboardingEnabled } from '@/lib/onboarding-enabled'
import { ackFreeTierNotice, type FreeTierRequester } from '@/store/free-tier'
import { $introReveal } from '@/store/intro-reveal'
import { clearFreeTierIntro } from '@/store/onboarding'
import { $onboardingGate, runGuideKickoff } from '@/store/onboarding-gate'

interface OnboardingChatGateProps {
  enabled: boolean
  onKickoff: () => Promise<boolean>
  requestGateway: FreeTierRequester
}

export function OnboardingChatGate({ enabled, onKickoff, requestGateway }: OnboardingChatGateProps) {
  const gateState = useStore($onboardingGate)
  const introState = useStore($introReveal)

  useEffect(() => {
    if (gateState.guideQueued && introState.phase === 'hidden') {
      takeGuideShape()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!enabled || !isOnboardingEnabled()) {
      return
    }

    const acknowledgeFreeTier = () => {
      clearFreeTierIntro()
      void ackFreeTierNotice(requestGateway).then(isAcked => {
        if (isAcked) {
          clearFreeTierIntro()
        }
      })
    }

    const unsubscribeIntro = $introReveal.subscribe(state => {
      if (state.phase === 'playing') {
        acknowledgeFreeTier()
      }
    })

    const unsubscribeGate = $onboardingGate.subscribe(state => {
      if (state.phase === 'guided') {
        acknowledgeFreeTier()
      }
    })

    return () => {
      unsubscribeIntro()
      unsubscribeGate()
    }
  }, [enabled, requestGateway])

  useEffect(() => {
    if (enabled && gateState.guideQueued && introState.phase === 'hidden') {
      void runGuideKickoff(onKickoff)
    }
  }, [enabled, gateState.guideQueued, introState.phase, onKickoff])

  return null
}

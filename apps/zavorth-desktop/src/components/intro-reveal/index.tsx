import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { takeGuideShape } from '@/components/onboarding-chat/assembly'
import {
  $introReveal,
  finishIntroReveal,
  installIntroRevealBridgeListeners,
  isIntroRevealEnabled,
  isIntroRevealSkipped,
  leaveIntroReveal,
  shouldPlayFirstRunIntro,
  startIntroReveal
} from '@/store/intro-reveal'
import { $desktopOnboarding } from '@/store/onboarding'
import { beginOnboardingFlow, beginOnboardingFlowWithoutIntro, queueGuideAfterIntro } from '@/store/onboarding-gate'

import { INTRO_DEADMAN_MS, INTRO_EXIT_MS } from './timeline'

interface IntroRevealGateProps {
  enabled: boolean
}

export function IntroRevealGate({ enabled }: IntroRevealGateProps) {
  const onboardingState = useStore($desktopOnboarding)
  const introState = useStore($introReveal)
  const prefersReducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    if (enabled && isIntroRevealEnabled()) {
      return installIntroRevealBridgeListeners()
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled || !isIntroRevealEnabled()) {
      return
    }

    return $introReveal.listen((state, previous) => {
      if (state.phase === 'hidden' && previous?.phase !== 'hidden') {
        queueGuideAfterIntro()
        takeGuideShape()
      }
    })
  }, [enabled])

  useEffect(() => {
    if (!enabled) {
      return
    }

    if (isIntroRevealSkipped()) {
      if (introState.phase === 'hidden') {
        beginOnboardingFlowWithoutIntro(onboardingState.firstRunSkipped)
        takeGuideShape()
      }
      return
    }

    if (introState.phase === 'hidden' && shouldPlayFirstRunIntro(onboardingState.firstRunSkipped)) {
      beginOnboardingFlow()
      startIntroReveal()
    }
  }, [enabled, introState.phase, onboardingState.firstRunSkipped])

  useEffect(() => {
    if (introState.phase === 'hidden') {
      return
    }

    const durationLimit = prefersReducedMotion ? 2600 : INTRO_DEADMAN_MS

    const timeoutTimer = window.setTimeout(
      introState.phase === 'leaving' ? finishIntroReveal : leaveIntroReveal,
      introState.phase === 'leaving' ? INTRO_EXIT_MS : durationLimit
    )

    return () => window.clearTimeout(timeoutTimer)
  }, [introState.phase, prefersReducedMotion])

  return null
}

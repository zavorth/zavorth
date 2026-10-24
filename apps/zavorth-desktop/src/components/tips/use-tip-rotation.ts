import { useEffect } from 'react'
import { useNavigate } from 'react-router'

import { SETTINGS_ROUTE } from '@/app/routes'
import type { Translations } from '@/i18n/types'
import { resolveTipAnchor } from '@/lib/tips/anchor'
import { TIP_CATALOG } from '@/lib/tips/catalog'
import { nextTip } from '@/lib/tips/rotation'
import { $localModelsEnabled } from '@/store/local-models-flag'
import { $awaitingResponse, $busy } from '@/store/session'
import { $activeTip, $lastTipId, $nextTipAt, $retiredTips, $tipsEnabled, $tipShownAt, showTip } from '@/store/tips'
import { checkTutorialLifetime } from '@/store/tutorial-lifetime'

import { offerLocalRuntimeUpdateTip } from './local-runtime-update-offer'
import { offerLocalSetupTip } from './local-setup-offer'

const EVALUATION_INTERVAL_MS = 30_000
const RUNTIME_UPDATE_INTERVAL_MS = 1_000
const SETTLING_DELAY_BASE_MS = 5 * 60_000
const SETTLING_DELAY_JITTER_MS = 5 * 60_000
const TYPING_IDLE_THRESHOLD_MS = 5_000

const OBSTRUCTING_CONTAINER_SELECTORS =
  '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[data-overlay-surface],.driver-popover'

function isApplicationInQuietState(lastInteractionTime: number): boolean {
  if (document.visibilityState !== 'visible' || !document.hasFocus()) {
    return false
  }

  if ($busy.get() || $awaitingResponse.get()) {
    return false
  }

  if (Date.now() - lastInteractionTime < TYPING_IDLE_THRESHOLD_MS) {
    return false
  }

  return !document.querySelector(OBSTRUCTING_CONTAINER_SELECTORS)
}

export function useTipRotation(localizedTips: Translations['tips']) {
  const navigate = useNavigate()

  useEffect(() => {
    checkTutorialLifetime()

    let lastKeystrokeTimestamp = 0
    let settledThresholdTime = Date.now() + SETTLING_DELAY_BASE_MS + Math.random() * SETTLING_DELAY_JITTER_MS

    const recordUserActivity = () => {
      lastKeystrokeTimestamp = Date.now()
    }

    const isRotationPeriodDue = () => {
      const scheduledNextTimestamp = $nextTipAt.get()
      return (
        Date.now() >= settledThresholdTime &&
        (scheduledNextTimestamp === null || Date.now() >= scheduledNextTimestamp)
      )
    }

    const navigateToLocalProviders = () => {
      navigate(`${SETTINGS_ROUTE}?tab=providers&pview=local`)
    }

    const attemptRuntimeUpdateOffer = () => {
      if (
        !$localModelsEnabled.get() ||
        !$tipsEnabled.get() ||
        $activeTip.get() ||
        !isApplicationInQuietState(lastKeystrokeTimestamp) ||
        !resolveTipAnchor(document, ['[data-tour="model-pill"]'])
      ) {
        return false
      }

      return offerLocalRuntimeUpdateTip(localizedTips, navigateToLocalProviders)
    }

    const evaluateNextTipCandidate = () => {
      checkTutorialLifetime()

      if (!$tipsEnabled.get() || $activeTip.get()) {
        return
      }

      if (!isRotationPeriodDue() || !isApplicationInQuietState(lastKeystrokeTimestamp)) {
        return
      }

      if (attemptRuntimeUpdateOffer() || offerLocalSetupTip(localizedTips, navigateToLocalProviders)) {
        return
      }

      const visibleCandidates = TIP_CATALOG.filter(candidate => resolveTipAnchor(document, candidate.targets))

      const selectedTipId = nextTip(
        TIP_CATALOG.map(c => c.id),
        visibleCandidates.map(c => c.id),
        {
          lastShownId: $lastTipId.get(),
          retired: $retiredTips.get(),
          seen: Object.keys($tipShownAt.get())
        }
      )

      const targetTip = visibleCandidates.find(item => item.id === selectedTipId)
      if (!targetTip) {
        return
      }

      showTip({
        keybind: targetTip.keybind,
        side: targetTip.side,
        targets: targetTip.targets,
        text: localizedTips.items[targetTip.id].text,
        tipId: targetTip.id,
        title: localizedTips.items[targetTip.id].title
      })
    }

    const unsubscribeTipsToggle = $tipsEnabled.listen(isActive => {
      if (isActive) {
        settledThresholdTime = Date.now()
        attemptRuntimeUpdateOffer()
        evaluateNextTipCandidate()
      }
    })

    const evaluationTimer = window.setInterval(evaluateNextTipCandidate, EVALUATION_INTERVAL_MS)
    const runtimeUpdateTimer = $localModelsEnabled.get()
      ? window.setInterval(attemptRuntimeUpdateOffer, RUNTIME_UPDATE_INTERVAL_MS)
      : undefined

    attemptRuntimeUpdateOffer()

    window.addEventListener('keydown', recordUserActivity, true)

    return () => {
      unsubscribeTipsToggle()
      window.clearInterval(evaluationTimer)

      if (runtimeUpdateTimer !== undefined) {
        window.clearInterval(runtimeUpdateTimer)
      }

      window.removeEventListener('keydown', recordUserActivity, true)
    }
  }, [localizedTips, navigate])
}

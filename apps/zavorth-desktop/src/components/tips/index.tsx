import './tips.css'

import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { useI18n } from '@/i18n'
import { resolveTipAnchor } from '@/lib/tips/anchor'
import type { TipId } from '@/lib/tips/catalog'
import { $activeTip, dismissTip, retireActiveTip } from '@/store/tips'

import { TipBubble } from './tip-bubble'
import { useTipRotation } from './use-tip-rotation'

const TIP_LINGER_TIMEOUT_MS = 22_000
const ANCHOR_SYNCHRONIZATION_INTERVAL_MS = 1_000

export function TipHost() {
  const { t } = useI18n()
  const currentTip = useStore($activeTip)
  const [resolvedAnchor, setResolvedAnchor] = useState<HTMLElement | null>(null)

  useTipRotation(t.tips)

  useEffect(() => {
    if (!currentTip) {
      setResolvedAnchor(null)
      return
    }

    const synchronizeAnchorState = () => {
      const locatedElement = resolveTipAnchor(document, currentTip.targets)

      if (locatedElement) {
        setResolvedAnchor(prev => (prev === locatedElement ? prev : locatedElement))
      } else {
        dismissTip()
      }
    }

    synchronizeAnchorState()

    const intervalHandle = window.setInterval(synchronizeAnchorState, ANCHOR_SYNCHRONIZATION_INTERVAL_MS)
    const timeoutHandle = window.setTimeout(dismissTip, TIP_LINGER_TIMEOUT_MS)

    return () => {
      window.clearInterval(intervalHandle)
      window.clearTimeout(timeoutHandle)
    }
  }, [currentTip])

  useEffect(() => {
    if (!resolvedAnchor) {
      return
    }

    resolvedAnchor.setAttribute('data-tip-anchored', 'true')

    return () => {
      resolvedAnchor.removeAttribute('data-tip-anchored')
    }
  }, [resolvedAnchor])

  if (!currentTip || !resolvedAnchor) {
    return null
  }

  const tipData = currentTip.tipId ? t.tips.items[currentTip.tipId as TipId] : undefined
  const displayTitle = currentTip.title ?? tipData?.title
  const displayText = currentTip.text ?? tipData?.text ?? ''

  return (
    <TipBubble
      action={currentTip.action}
      anchor={resolvedAnchor}
      key={currentTip.tipId ?? 'tip'}
      keybind={currentTip.keybind}
      onClose={retireActiveTip}
      side={currentTip.side}
      text={displayText}
      title={displayTitle}
    />
  )
}

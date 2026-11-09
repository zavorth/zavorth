import { useEffect, useRef, useState } from 'react'
import { useI18n } from '@/i18n'
import { resetBrowseState } from '@/store/composer-input-history'
import { pickPlaceholder } from '../composer-utils'

export interface UseComposerPlaceholderOptions {
  readonly disabled: boolean
  readonly reconnecting: boolean
  readonly sessionId: null | string | undefined
}

export function useComposerPlaceholder({
  disabled,
  reconnecting,
  sessionId
}: UseComposerPlaceholderOptions): string {
  const { t } = useI18n()
  const newSessionTemplates = t.composer.newSessionPlaceholders
  const followUpTemplates = t.composer.followUpPlaceholders

  const [restingPlaceholder, setRestingPlaceholder] = useState<string>(() =>
    pickPlaceholder(sessionId ? followUpTemplates : newSessionTemplates)
  )

  const priorSessionIdRef = useRef(sessionId)

  useEffect(() => {
    const previousSessionId = priorSessionIdRef.current
    priorSessionIdRef.current = sessionId

    if (previousSessionId === sessionId) {
      return
    }

    if (previousSessionId == null && sessionId) {
      return
    }

    resetBrowseState(previousSessionId)
    setRestingPlaceholder(pickPlaceholder(sessionId ? followUpTemplates : newSessionTemplates))
  }, [followUpTemplates, newSessionTemplates, sessionId])

  if (disabled) {
    return reconnecting ? t.composer.placeholderReconnecting : t.composer.placeholderStarting
  }

  return restingPlaceholder
}

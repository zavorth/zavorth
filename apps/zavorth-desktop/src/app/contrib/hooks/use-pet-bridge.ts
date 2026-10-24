import { useEffect, useRef } from 'react'

import { setPetActivity } from '@/store/pet'
import { setPetScale } from '@/store/pet-gallery'
import { setPetOverlayOpenAppHandler, setPetOverlayScaleHandler, setPetOverlaySubmitHandler } from '@/store/pet-overlay'
import { $sessions } from '@/store/session'
import { $attentionSessionIds } from '@/store/session-states'
import { isAuxiliaryWindow } from '@/store/windows'

import type { GatewayRequester } from '../types'

export interface PetBridgeParams {
  readonly requestGateway: GatewayRequester
  readonly resumeSession: (sessionId: string) => Promise<unknown> | unknown
  readonly submitText: (text: string) => Promise<unknown> | unknown
}

export function usePetBridge({ requestGateway, resumeSession, submitText }: PetBridgeParams): void {
  const submitTextCallbackRef = useRef(submitText)
  submitTextCallbackRef.current = submitText
  const resumeSessionCallbackRef = useRef(resumeSession)
  resumeSessionCallbackRef.current = resumeSession
  const requestGatewayCallbackRef = useRef(requestGateway)
  requestGatewayCallbackRef.current = requestGateway

  useEffect(() => {
    if (isAuxiliaryWindow()) {
      return
    }

    setPetOverlaySubmitHandler(promptText => void submitTextCallbackRef.current(promptText))
    setPetOverlayScaleHandler(scaleVal => setPetScale(requestGatewayCallbackRef.current, scaleVal))
    setPetOverlayOpenAppHandler(() => {
      const mostRecentSession = $sessions.get()[0]

      if (mostRecentSession?.id) {
        void resumeSessionCallbackRef.current(mostRecentSession.id)
      }
    })

    return () => {
      setPetOverlaySubmitHandler(null)
      setPetOverlayOpenAppHandler(null)
      setPetOverlayScaleHandler(null)
    }
  }, [])

  useEffect(() => {
    const synchronizeAwaitingState = () =>
      setPetActivity({ awaitingInput: $attentionSessionIds.get().length > 0 })

    synchronizeAwaitingState()
    return $attentionSessionIds.listen(synchronizeAwaitingState)
  }, [])
}

import { useCallback, useEffect, useRef, useState } from 'react'

import { useI18n } from '@/i18n'
import { startThinkingSound, stopThinkingSound } from '@/lib/thinking-sound'
import { monitorSpeechDuringPlayback } from '@/lib/voice-barge-in'
import {
  markVoicePlaybackInterrupted,
  playSpeechText,
  type SpeechStreamSession,
  startSpeechStream,
  stopVoicePlayback
} from '@/lib/voice-playback'
import { isVoiceStopCommand } from '@/lib/voice-stop-word'
import { notify, notifyError } from '@/store/notifications'
import { $voicePlayback } from '@/store/voice-playback'

import { useMicRecorder } from './use-mic-recorder'

export type ConversationStatus = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking'

interface PendingVoiceResponse {
  id: string
  pending: boolean
  text: string
}

interface VoiceConversationOptions {
  beforeMicOpen?: () => Promise<void> | void
  busy: boolean
  consumePendingResponse: () => void
  enabled: boolean
  onFatalError?: () => void
  onInterrupt?: () => Promise<void> | void
  onStopWord?: () => void
  onSubmit: (text: string) => Promise<void> | void
  onTranscribeAudio?: (audio: Blob) => Promise<string>
  pendingResponse: () => PendingVoiceResponse | null
}

const INTERRUPT_SETTLE_TIMEOUT_MS = 5_000

export function useVoiceConversation({
  beforeMicOpen,
  busy,
  consumePendingResponse,
  enabled,
  onFatalError,
  onInterrupt,
  onStopWord,
  onSubmit,
  onTranscribeAudio,
  pendingResponse
}: VoiceConversationOptions) {
  const { t } = useI18n()
  const localizedVoiceCopy = t.notifications.voice
  const { handle, level } = useMicRecorder(localizedVoiceCopy)

  const [conversationStatus, setConversationStatus] = useState<ConversationStatus>('idle')
  const [isMicrophoneMuted, setIsMicrophoneMuted] = useState(false)

  const activeTurnTimeoutRef = useRef<number | null>(null)
  const isPendingStartRef = useRef(false)
  const isClosingTurnRef = useRef(false)
  const isAwaitingSpokenTurnRef = useRef(false)
  const activeResponseIdRef = useRef<string | null>(null)
  const spokenSourceOffsetRef = useRef(0)
  const activeSpeechSessionRef = useRef<SpeechStreamSession | null>(null)
  const stopBargeMonitorCallbackRef = useRef<(() => void) | null>(null)
  const isBargeCaptureInProgressRef = useRef(false)
  const hasBargeTriggeredRef = useRef(false)
  const speechStartSequenceRef = useRef(0)

  const enabledStateRef = useRef(enabled)
  const mutedStateRef = useRef(isMicrophoneMuted)
  const busyStateRef = useRef(busy)
  const conversationStatusRef = useRef<ConversationStatus>('idle')
  const previousEnabledRef = useRef(enabled)

  const onStopWordHandlerRef = useRef(onStopWord)
  const onInterruptHandlerRef = useRef(onInterrupt)
  const beforeMicOpenHandlerRef = useRef(beforeMicOpen)

  useEffect(() => {
    onInterruptHandlerRef.current = onInterrupt
  }, [onInterrupt])

  useEffect(() => {
    onStopWordHandlerRef.current = onStopWord
  }, [onStopWord])

  useEffect(() => {
    beforeMicOpenHandlerRef.current = beforeMicOpen
  }, [beforeMicOpen])

  useEffect(() => {
    enabledStateRef.current = enabled
  }, [enabled])

  useEffect(() => {
    mutedStateRef.current = isMicrophoneMuted
  }, [isMicrophoneMuted])

  useEffect(() => {
    busyStateRef.current = busy
  }, [busy])

  useEffect(() => {
    conversationStatusRef.current = conversationStatus
  }, [conversationStatus])

  const clearTurnTimer = () => {
    if (activeTurnTimeoutRef.current) {
      window.clearTimeout(activeTurnTimeoutRef.current)
      activeTurnTimeoutRef.current = null
    }
  }

  const terminateSpeechSession = () => {
    stopBargeMonitorCallbackRef.current?.()
    stopBargeMonitorCallbackRef.current = null
    isBargeCaptureInProgressRef.current = false
    hasBargeTriggeredRef.current = false
    activeSpeechSessionRef.current = null
    activeResponseIdRef.current = null
    spokenSourceOffsetRef.current = 0
  }

  const executeTurnProcessing = useCallback(
    async (forceTranscription = false) => {
      if (isClosingTurnRef.current) {
        return
      }

      isClosingTurnRef.current = true
      clearTurnTimer()
      setConversationStatus('transcribing')

      try {
        const audioRecordingResult = await handle.stop()

        if (!audioRecordingResult || (!audioRecordingResult.heardSpeech && !forceTranscription) || !onTranscribeAudio) {
          if (
            enabledStateRef.current &&
            !mutedStateRef.current &&
            !busyStateRef.current &&
            conversationStatusRef.current !== 'speaking'
          ) {
            isPendingStartRef.current = true
          }

          setConversationStatus('idle')
          return
        }

        try {
          const transcribedQuery = (await onTranscribeAudio(audioRecordingResult.audio)).trim()

          if (!transcribedQuery) {
            if (enabledStateRef.current) {
              isPendingStartRef.current = true
            }

            setConversationStatus('idle')
            return
          }

          if (isVoiceStopCommand(transcribedQuery)) {
            terminateSpeechSession()
            setConversationStatus('idle')
            onStopWordHandlerRef.current?.()
            return
          }

          isAwaitingSpokenTurnRef.current = true
          terminateSpeechSession()
          await onSubmit(transcribedQuery)
          setConversationStatus('thinking')
        } catch (err) {
          notifyError(err, localizedVoiceCopy.transcriptionFailed)

          if (enabledStateRef.current && !mutedStateRef.current && !busyStateRef.current) {
            isPendingStartRef.current = true
          }

          setConversationStatus('idle')
        }
      } finally {
        isClosingTurnRef.current = false
      }
    },
    [handle, onSubmit, onTranscribeAudio, localizedVoiceCopy.transcriptionFailed]
  )

  const initiateListening = useCallback(async () => {
    isPendingStartRef.current = false

    if (!enabledStateRef.current || mutedStateRef.current || busyStateRef.current) {
      return
    }

    if (isBargeCaptureInProgressRef.current || conversationStatusRef.current !== 'idle') {
      return
    }

    try {
      await beforeMicOpenHandlerRef.current?.()
    } catch {
      // Allow user explicit activation even if pausing background capture fails
    }

    if (
      !enabledStateRef.current ||
      mutedStateRef.current ||
      busyStateRef.current ||
      conversationStatusRef.current !== 'idle'
    ) {
      return
    }

    try {
      await handle.start({
        idleSilenceMs: 12_000,
        onError: error => {
          notifyError(error, localizedVoiceCopy.microphoneFailed)
          isPendingStartRef.current = false
          onFatalError?.()
        },
        onSilence: () => void executeTurnProcessing(),
        silenceLevel: 0.075,
        silenceMs: 1_250
      })

      setConversationStatus('listening')
      clearTurnTimer()
      activeTurnTimeoutRef.current = window.setTimeout(() => void executeTurnProcessing(), 60_000)
    } catch (err) {
      notifyError(err, localizedVoiceCopy.couldNotStartSession)
      isPendingStartRef.current = false
      setConversationStatus('idle')
      onFatalError?.()
    }
  }, [
    executeTurnProcessing,
    handle,
    onFatalError,
    localizedVoiceCopy.couldNotStartSession,
    localizedVoiceCopy.microphoneFailed
  ])

  const settleSpeechTurn = useCallback(
    (isBarged: boolean, wasExplicitlyHalted = false) => {
      if (isBarged || !isAwaitingSpokenTurnRef.current) {
        isAwaitingSpokenTurnRef.current = false
        consumePendingResponse()
      }

      if (isBargeCaptureInProgressRef.current) {
        activeSpeechSessionRef.current = null
        activeResponseIdRef.current = null
        spokenSourceOffsetRef.current = 0
        setConversationStatus('listening')
        return
      }

      terminateSpeechSession()

      const wasCancelledByOperator =
        wasExplicitlyHalted ||
        (speechStartSequenceRef.current > 0 && $voicePlayback.get().sequence > speechStartSequenceRef.current)

      speechStartSequenceRef.current = 0

      if (enabledStateRef.current && !wasCancelledByOperator) {
        isPendingStartRef.current = true
      }

      setConversationStatus('idle')
    },
    [consumePendingResponse]
  )

  const submitCapturedAudioUtterance = useCallback(
    async (capturedAudio: Blob | null) => {
      const restoreListeningState = () => {
        if (enabledStateRef.current && !mutedStateRef.current) {
          isPendingStartRef.current = true
        }
        setConversationStatus('idle')
      }

      if (!capturedAudio || !onTranscribeAudio) {
        restoreListeningState()
        return
      }

      setConversationStatus('transcribing')

      try {
        const transcribedText = (await onTranscribeAudio(capturedAudio)).trim()
        if (!transcribedText) {
          restoreListeningState()
          return
        }

        if (isVoiceStopCommand(transcribedText)) {
          terminateSpeechSession()
          setConversationStatus('idle')
          onStopWordHandlerRef.current?.()
          return
        }

        const deadline = Date.now() + INTERRUPT_SETTLE_TIMEOUT_MS
        while (busyStateRef.current && Date.now() < deadline) {
          await new Promise(resolve => window.setTimeout(resolve, 100))
        }

        isAwaitingSpokenTurnRef.current = true
        terminateSpeechSession()
        consumePendingResponse()
        await onSubmit(transcribedText)
        setConversationStatus('thinking')
      } catch (err) {
        notifyError(err, localizedVoiceCopy.transcriptionFailed)
        restoreListeningState()
      }
    },
    [consumePendingResponse, onSubmit, onTranscribeAudio, localizedVoiceCopy.transcriptionFailed]
  )

  const ensureFullDuplexBargeMonitor = useCallback(() => {
    if (stopBargeMonitorCallbackRef.current) {
      return
    }

    stopBargeMonitorCallbackRef.current = monitorSpeechDuringPlayback({
      isPlaying: () => $voicePlayback.get().status === 'speaking',
      onSpeech: () => {
        isBargeCaptureInProgressRef.current = true
        hasBargeTriggeredRef.current = true
        markVoicePlaybackInterrupted()
        stopVoicePlayback()

        if (busyStateRef.current) {
          void onInterruptHandlerRef.current?.()
        }
      },
      onUtterance: capturedBlob => {
        isBargeCaptureInProgressRef.current = false
        stopBargeMonitorCallbackRef.current = null
        void submitCapturedAudioUtterance(capturedBlob)
      }
    })
  }, [submitCapturedAudioUtterance])

  const feedIncomingTextToSpeechSession = useCallback(
    (responseIdentifier: string) => {
      const activeSession = activeSpeechSessionRef.current
      if (!activeSession || activeResponseIdRef.current !== responseIdentifier) {
        return
      }

      const latestResponse = pendingResponse()
      if (latestResponse && latestResponse.id === responseIdentifier) {
        if (latestResponse.text.length > spokenSourceOffsetRef.current) {
          activeSession.append(latestResponse.text.slice(spokenSourceOffsetRef.current))
          spokenSourceOffsetRef.current = latestResponse.text.length
        }

        if (!latestResponse.pending && !busyStateRef.current) {
          activeSession.finish()
        }
      } else if (!busyStateRef.current) {
        activeSession.finish()
      }
    },
    [pendingResponse]
  )

  const pollAndPlayFallbackSpeech = useCallback(
    (responseIdentifier: string) => {
      const pollLoop = () => {
        if (activeResponseIdRef.current !== responseIdentifier) {
          return
        }

        const candidateResponse = pendingResponse()
        if (!candidateResponse || candidateResponse.id !== responseIdentifier) {
          settleSpeechTurn(false)
          return
        }

        if (candidateResponse.pending || busyStateRef.current) {
          window.setTimeout(pollLoop, 250)
          return
        }

        ensureFullDuplexBargeMonitor()

        const playbackOperation = playSpeechText(candidateResponse.text, { source: 'voice-conversation' })
        speechStartSequenceRef.current = $voicePlayback.get().sequence

        void playbackOperation
          .catch(err => notifyError(err, localizedVoiceCopy.playbackFailed))
          .finally(() => {
            if (activeResponseIdRef.current === responseIdentifier) {
              isAwaitingSpokenTurnRef.current = false
              settleSpeechTurn(hasBargeTriggeredRef.current)
            }
          })
      }

      pollLoop()
    },
    [ensureFullDuplexBargeMonitor, pendingResponse, settleSpeechTurn, localizedVoiceCopy.playbackFailed]
  )

  const streamLiveSpeechResponse = useCallback(
    (responseIdentifier: string) => {
      const sequencePriorToStart = $voicePlayback.get().sequence

      activeResponseIdRef.current = responseIdentifier
      spokenSourceOffsetRef.current = 0
      setConversationStatus('speaking')
      ensureFullDuplexBargeMonitor()

      void (async () => {
        const speechSession = await startSpeechStream({ source: 'voice-conversation' })

        if (activeResponseIdRef.current !== responseIdentifier) {
          if (speechSession) {
            stopVoicePlayback()
          }
          return
        }

        if (!speechSession) {
          if ($voicePlayback.get().sequence > sequencePriorToStart) {
            isAwaitingSpokenTurnRef.current = false
            settleSpeechTurn(false, true)
            return
          }

          activeSpeechSessionRef.current = null
          pollAndPlayFallbackSpeech(responseIdentifier)
          return
        }

        const sequenceAfterInitialization = $voicePlayback.get().sequence
        const userStoppedDuringStart = sequenceAfterInitialization > sequencePriorToStart + 1

        speechStartSequenceRef.current = sequenceAfterInitialization
        activeSpeechSessionRef.current = speechSession

        if (userStoppedDuringStart) {
          stopVoicePlayback()
          isAwaitingSpokenTurnRef.current = false
          settleSpeechTurn(false, true)
          return
        }

        const feedIntervalHandle = window.setInterval(
          () => feedIncomingTextToSpeechSession(responseIdentifier),
          150
        )
        feedIncomingTextToSpeechSession(responseIdentifier)

        const sessionResult = await speechSession.done
        window.clearInterval(feedIntervalHandle)

        if (activeResponseIdRef.current !== responseIdentifier) {
          return
        }

        if (sessionResult === 'fallback') {
          pollAndPlayFallbackSpeech(responseIdentifier)
          return
        }

        isAwaitingSpokenTurnRef.current = false
        settleSpeechTurn(hasBargeTriggeredRef.current)
      })()
    },
    [
      ensureFullDuplexBargeMonitor,
      feedIncomingTextToSpeechSession,
      pollAndPlayFallbackSpeech,
      settleSpeechTurn
    ]
  )

  const start = useCallback(async () => {
    if (!onTranscribeAudio) {
      notify({
        kind: 'warning',
        message: localizedVoiceCopy.configureSpeechToText,
        title: localizedVoiceCopy.unavailable
      })
      onFatalError?.()
      return
    }

    setIsMicrophoneMuted(false)
    isAwaitingSpokenTurnRef.current = false
    terminateSpeechSession()
    consumePendingResponse()
    isPendingStartRef.current = true
    await initiateListening()
  }, [
    consumePendingResponse,
    initiateListening,
    onFatalError,
    onTranscribeAudio,
    localizedVoiceCopy.configureSpeechToText,
    localizedVoiceCopy.unavailable
  ])

  const end = useCallback(async () => {
    isPendingStartRef.current = false
    clearTurnTimer()
    stopVoicePlayback()
    handle.cancel()
    isClosingTurnRef.current = false
    isAwaitingSpokenTurnRef.current = false
    terminateSpeechSession()
    consumePendingResponse()
    setIsMicrophoneMuted(false)
    setConversationStatus('idle')
  }, [consumePendingResponse, handle])

  const stopTurn = useCallback(() => {
    if (conversationStatusRef.current === 'listening') {
      void executeTurnProcessing(true)
    }
  }, [executeTurnProcessing])

  const toggleMute = useCallback(() => {
    setIsMicrophoneMuted(currentValue => {
      const nextValue = !currentValue

      if (nextValue) {
        clearTurnTimer()
        handle.cancel()
        setConversationStatus('idle')
      } else if (enabledStateRef.current && !busyStateRef.current && conversationStatusRef.current === 'idle') {
        isPendingStartRef.current = true
      }

      return nextValue
    })
  }, [handle])

  useEffect(() => {
    if (!enabled) {
      return
    }

    const handleSpacebarKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return
      }

      if (conversationStatusRef.current !== 'listening') {
        return
      }

      event.preventDefault()
      stopTurn()
    }

    window.addEventListener('keydown', handleSpacebarKey, { capture: true })
    return () => window.removeEventListener('keydown', handleSpacebarKey, { capture: true })
  }, [enabled, stopTurn])

  useEffect(() => {
    if (enabled && !isMicrophoneMuted && conversationStatus === 'thinking') {
      startThinkingSound()
      return stopThinkingSound
    }

    stopThinkingSound()
    return undefined
  }, [enabled, isMicrophoneMuted, conversationStatus])

  useEffect(() => {
    if (!enabled || isMicrophoneMuted) {
      return
    }

    if (isAwaitingSpokenTurnRef.current && conversationStatus !== 'speaking') {
      if (conversationStatus === 'thinking' && (busy || isBargeCaptureInProgressRef.current)) {
        ensureFullDuplexBargeMonitor()
      }

      const activeResponse = pendingResponse()
      if (activeResponse) {
        streamLiveSpeechResponse(activeResponse.id)
        return
      }

      if (!busy && conversationStatus === 'thinking' && !isBargeCaptureInProgressRef.current) {
        isAwaitingSpokenTurnRef.current = false
        terminateSpeechSession()
        isPendingStartRef.current = true
        setConversationStatus('idle')
        return
      }
    }

    if (busy || conversationStatus !== 'idle') {
      return
    }

    if (isPendingStartRef.current) {
      void initiateListening()
    }
  }, [
    busy,
    conversationStatus,
    enabled,
    ensureFullDuplexBargeMonitor,
    initiateListening,
    isMicrophoneMuted,
    pendingResponse,
    streamLiveSpeechResponse
  ])

  useEffect(() => {
    if (enabled && !previousEnabledRef.current) {
      void start()
    }

    if (!enabled && previousEnabledRef.current) {
      void end()
    }

    previousEnabledRef.current = enabled
  }, [enabled, end, start])

  return {
    end,
    level,
    muted: isMicrophoneMuted,
    start,
    status: conversationStatus,
    stopTurn,
    toggleMute
  }
}

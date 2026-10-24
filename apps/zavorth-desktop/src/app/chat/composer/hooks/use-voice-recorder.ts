import { useEffect, useRef, useState } from 'react'

import { useI18n } from '@/i18n'
import { notify, notifyError } from '@/store/notifications'

import type { VoiceActivityState, VoiceStatus } from '../types'

import { useMicRecorder } from './use-mic-recorder'

interface VoiceRecorderOptions {
  focusInput: () => void
  maxRecordingSeconds: number
  onTranscribeAudio?: (audio: Blob) => Promise<string>
  onTranscript: (text: string) => void
}

export function useVoiceRecorder({
  focusInput,
  maxRecordingSeconds,
  onTranscribeAudio,
  onTranscript
}: VoiceRecorderOptions) {
  const { t } = useI18n()
  const localizedVoiceCopy = t.notifications.voice
  const { handle, level, recording } = useMicRecorder(localizedVoiceCopy)

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle')
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const recordingStartTimeRef = useRef(0)
  const pollIntervalRef = useRef<number | null>(null)
  const maxTimeoutRef = useRef<number | null>(null)

  const clearRecorderTimers = () => {
    if (pollIntervalRef.current) {
      window.clearInterval(pollIntervalRef.current)
      pollIntervalRef.current = null
    }

    if (maxTimeoutRef.current) {
      window.clearTimeout(maxTimeoutRef.current)
      maxTimeoutRef.current = null
    }
  }

  useEffect(() => () => clearRecorderTimers(), [])

  const stop = async () => {
    clearRecorderTimers()
    const recordedResult = await handle.stop()

    if (!recordedResult || !onTranscribeAudio) {
      setVoiceStatus('idle')
      return
    }

    setVoiceStatus('transcribing')

    try {
      const transcriptionResult = (await onTranscribeAudio(recordedResult.audio)).trim()

      if (!transcriptionResult) {
        notify({
          kind: 'warning',
          message: localizedVoiceCopy.tryRecordingAgain,
          title: localizedVoiceCopy.noSpeechDetected
        })
      } else {
        onTranscript(transcriptionResult)
      }
    } catch (err) {
      notifyError(err, localizedVoiceCopy.transcriptionFailed)
    } finally {
      setVoiceStatus('idle')
      focusInput()
    }
  }

  const start = async () => {
    if (!onTranscribeAudio) {
      notify({
        kind: 'warning',
        message: localizedVoiceCopy.transcriptionUnavailable,
        title: localizedVoiceCopy.unavailable
      })
      return
    }

    try {
      await handle.start({ onError: err => notifyError(err, localizedVoiceCopy.recordingFailed) })
      recordingStartTimeRef.current = Date.now()
      setElapsedSeconds(0)
      setVoiceStatus('recording')
      pollIntervalRef.current = window.setInterval(
        () => setElapsedSeconds((Date.now() - recordingStartTimeRef.current) / 1000),
        250
      )
      const durationLimit = Math.max(1, Math.min(Math.trunc(maxRecordingSeconds), 600))
      maxTimeoutRef.current = window.setTimeout(() => void stop(), durationLimit * 1000)
    } catch (err) {
      setVoiceStatus('idle')
      notifyError(err, localizedVoiceCopy.recordingFailed)
    }
  }

  const dictate = () => {
    if (recording) {
      void stop()
    } else if (voiceStatus === 'idle') {
      void start()
    }
  }

  const voiceActivityState: VoiceActivityState = {
    elapsedSeconds,
    level,
    status: voiceStatus
  }

  return { dictate, voiceActivityState, voiceStatus }
}

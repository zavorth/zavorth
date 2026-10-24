import { useStore } from '@nanostores/react'
import { useEffect, useRef } from 'react'

import { playSpeechText } from '@/lib/voice-playback'
import { ownsAmbientCue } from '@/store/ambient'
import { notifyError } from '@/store/notifications'
import { $voicePlayback } from '@/store/voice-playback'
import { $autoSpeakReplies } from '@/store/voice-prefs'

import { useComposerScope } from '../scope'

interface AutoSpeakReply {
  id: string
  pending: boolean
  text: string
}

interface UseAutoSpeakReplies {
  conversationActive: boolean
  failureLabel: string
  markSpoken: () => void
  pendingReply: () => AutoSpeakReply | null
  sessionId: string | null | undefined
}

export function useAutoSpeakReplies({
  conversationActive,
  failureLabel,
  markSpoken,
  pendingReply,
  sessionId
}: UseAutoSpeakReplies) {
  const isAutoSpeakEnabled = useStore($autoSpeakReplies)
  const { $messages } = useComposerScope()
  const optionsRef = useRef({ conversationActive, failureLabel, markSpoken, pendingReply })
  optionsRef.current = { conversationActive, failureLabel, markSpoken, pendingReply }

  useEffect(() => {
    if (!isAutoSpeakEnabled) {
      return undefined
    }

    optionsRef.current.markSpoken()

    const processLatestAssistantTurn = () => {
      const {
        conversationActive: isConversationActive,
        failureLabel: localizedFailureLabel,
        markSpoken: registerSpoken,
        pendingReply: getPendingReply
      } = optionsRef.current

      if (isConversationActive || $voicePlayback.get().status !== 'idle') {
        return
      }

      const activeReply = getPendingReply()
      if (!activeReply || activeReply.pending) {
        return
      }

      registerSpoken()
      void ownsAmbientCue(`speak:${activeReply.id}`).then(isPrimarySpeaker => {
        if (isPrimarySpeaker) {
          void playSpeechText(activeReply.text, { messageId: activeReply.id, source: 'read-aloud' }).catch(err =>
            notifyError(err, localizedFailureLabel)
          )
        }
      })
    }

    const unbindListeners = [
      $messages.subscribe(processLatestAssistantTurn),
      $voicePlayback.listen(processLatestAssistantTurn)
    ]

    return () => unbindListeners.forEach(unbind => unbind())
  }, [$messages, isAutoSpeakEnabled, sessionId])
}

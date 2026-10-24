import { useStore } from '@nanostores/react'
import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react'

import { useI18n } from '@/i18n'
import { resetBrowseState } from '@/store/composer-input-history'
import {
  $parkedQueueSessions,
  $queuedPromptsBySession,
  getQueuedPrompts,
  MAX_AUTO_DRAIN_ATTEMPTS,
  type QueuedPromptEntry,
  removeQueuedPrompt,
  shouldAutoDrain
} from '@/store/composer-queue'
import { notify } from '@/store/notifications'
import { $sessions, $sessionsLoading, idsShareLineage } from '@/store/session'
import { $workingSessionIds } from '@/store/session-states'

import type { SubmitTextOptions } from './use-prompt-actions/utils'

export type SubmitQueuedPrompt = (text: string, options?: SubmitTextOptions) => Promise<boolean> | boolean

export interface BackgroundQueueDrainOptions {
  readonly enabled: boolean
  readonly runtimeIdByStoredSessionIdRef: MutableRefObject<Map<string, string>>
  readonly selectedStoredSessionId: string | null
  readonly submitText: SubmitQueuedPrompt
}

const BACKGROUND_DRAIN_RETRY_INTERVAL_MS = 750

export function useBackgroundQueueDrain({
  enabled,
  runtimeIdByStoredSessionIdRef,
  selectedStoredSessionId,
  submitText
}: BackgroundQueueDrainOptions) {
  const { t } = useI18n()
  const queuedPromptsMap = useStore($queuedPromptsBySession)
  const parkedSessionsMap = useStore($parkedQueueSessions)
  const isSessionsLoading = useStore($sessionsLoading)
  const activeWorkingIds = useStore($workingSessionIds)
  const submitTextRef = useRef(submitText)
  const activeDrainingKeysRef = useRef(new Set<string>())
  const drainAttemptCountsRef = useRef(new Map<string, number>())
  const pendingRetryTimerHandles = useRef<number[]>([])
  const [retryTickCounter, setRetryTickCounter] = useState(0)

  // eslint-disable-next-line no-restricted-syntax -- latest callback ref pattern
  useEffect(() => {
    submitTextRef.current = submitText
  }, [submitText])

  const scheduleNextRetry = useCallback(() => {
    if (typeof window === 'undefined') {
      return
    }

    const timer = window.setTimeout(() => {
      pendingRetryTimerHandles.current = pendingRetryTimerHandles.current.filter(id => id !== timer)
      setRetryTickCounter(prev => prev + 1)
    }, BACKGROUND_DRAIN_RETRY_INTERVAL_MS)

    pendingRetryTimerHandles.current.push(timer)
  }, [])

  useEffect(
    () => () => {
      for (const timer of pendingRetryTimerHandles.current) {
        window.clearTimeout(timer)
      }
      pendingRetryTimerHandles.current = []
    },
    []
  )

  const processSessionQueueDrain = useCallback(
    (sessionKey: string, targetEntry: QueuedPromptEntry) => {
      if (activeDrainingKeysRef.current.has(sessionKey)) {
        return
      }

      activeDrainingKeysRef.current.add(sessionKey)

      const handleDrainFailure = () => {
        const failureCount = (drainAttemptCountsRef.current.get(targetEntry.id) ?? 0) + 1
        drainAttemptCountsRef.current.set(targetEntry.id, failureCount)

        if (failureCount >= MAX_AUTO_DRAIN_ATTEMPTS) {
          notify({
            id: `composer-background-queue-stuck-${sessionKey}`,
            kind: 'error',
            title: t.composer.queueStuckTitle,
            message: t.composer.queueStuckBody
          })
          return
        }

        scheduleNextRetry()
      }

      void Promise.resolve()
        .then(async () => {
          const matchingEntry = getQueuedPrompts(sessionKey).find(cand => cand.id === targetEntry.id)
          if (!matchingEntry) {
            return true
          }

          const runtimeSessionId = runtimeIdByStoredSessionIdRef.current.get(sessionKey) ?? null

          const isAccepted = await Promise.resolve(
            submitTextRef.current(matchingEntry.text, {
              attachments: matchingEntry.attachments,
              fromQueue: true,
              sessionId: runtimeSessionId,
              storedSessionId: sessionKey
            })
          )

          if (isAccepted === false) {
            return false
          }

          drainAttemptCountsRef.current.delete(matchingEntry.id)
          removeQueuedPrompt(sessionKey, matchingEntry.id)
          resetBrowseState(runtimeSessionId)
          return true
        })
        .then(accepted => {
          if (!accepted) {
            handleDrainFailure()
          }
        })
        .catch(handleDrainFailure)
        .finally(() => {
          activeDrainingKeysRef.current.delete(sessionKey)
        })
    },
    [runtimeIdByStoredSessionIdRef, scheduleNextRetry, t]
  )

  useEffect(() => {
    if (!enabled || isSessionsLoading) {
      return
    }

    const availableSessions = $sessions.get()
    const activeWorkingList = [...activeWorkingIds]

    for (const [sessionKey, promptEntries] of Object.entries(queuedPromptsMap)) {
      const isCurrentlySelected =
        Boolean(selectedStoredSessionId) &&
        idsShareLineage(sessionKey, selectedStoredSessionId!, availableSessions)

      const isLineageBusy = activeWorkingList.some(workingId =>
        idsShareLineage(sessionKey, workingId, availableSessions)
      )

      if (
        isCurrentlySelected ||
        activeDrainingKeysRef.current.has(sessionKey) ||
        !shouldAutoDrain({
          isBusy: isLineageBusy,
          parked: Boolean(parkedSessionsMap[sessionKey]),
          queueLength: promptEntries.length
        })
      ) {
        continue
      }

      const firstEntry = promptEntries[0]

      if (!firstEntry || (drainAttemptCountsRef.current.get(firstEntry.id) ?? 0) >= MAX_AUTO_DRAIN_ATTEMPTS) {
        continue
      }

      processSessionQueueDrain(sessionKey, firstEntry)
    }
  }, [
    processSessionQueueDrain,
    enabled,
    parkedSessionsMap,
    queuedPromptsMap,
    retryTickCounter,
    selectedStoredSessionId,
    isSessionsLoading,
    activeWorkingIds
  ])
}

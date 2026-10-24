import { useStore } from '@nanostores/react'
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'

import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { useSessionSlice } from '@/lib/use-session-slice'
import { type ComposerAttachment } from '@/store/composer'
import { resetBrowseState } from '@/store/composer-input-history'
import {
  $parkedQueueSessions,
  $queuedPromptsBySession,
  enqueueQueuedPrompt,
  getQueuedPrompts,
  isSteerableEntry,
  MAX_AUTO_DRAIN_ATTEMPTS,
  migrateQueuedPrompts,
  promoteQueuedPrompt,
  type QueuedPromptEntry,
  removeQueuedPrompt,
  shouldAutoDrain,
  unparkQueuedPrompts,
  updateQueuedPrompt
} from '@/store/composer-queue'
import { notify } from '@/store/notifications'
import { $sessionsLoading } from '@/store/session'

import { cloneAttachments, type QueueEditState } from '../composer-utils'
import { useComposerScope } from '../scope'
import type { ChatBarProps } from '../types'

interface UseComposerQueueArgs {
  activeQueueSessionKey: string | null
  attachments: ComposerAttachment[]
  busy: boolean
  clearDraft: () => void
  draftRef: RefObject<string>
  focusInput: () => void
  loadIntoComposer: (text: string, attachments: ComposerAttachment[]) => void
  onCancel: ChatBarProps['onCancel']
  onSteer: ChatBarProps['onSteer']
  onSubmit: ChatBarProps['onSubmit']
  queueEditRef: RefObject<QueueEditState | null>
  queueSessionKey: ChatBarProps['queueSessionKey']
  sessionId: string | null | undefined
}

export function useComposerQueue({
  activeQueueSessionKey,
  attachments,
  busy,
  clearDraft,
  draftRef,
  focusInput,
  loadIntoComposer,
  onCancel,
  onSteer,
  onSubmit,
  queueEditRef,
  queueSessionKey,
  sessionId
}: UseComposerQueueArgs) {
  const { t } = useI18n()
  const composerScope = useComposerScope()

  const queuedPrompts = useSessionSlice($queuedPromptsBySession, activeQueueSessionKey)
  const parkedSessionMap = useStore($parkedQueueSessions)
  const isQueueParked = Boolean(activeQueueSessionKey && parkedSessionMap[activeQueueSessionKey])
  const areSessionsLoading = useStore($sessionsLoading)

  const [queueEditState, setQueueEditState] = useState<QueueEditState | null>(null)
  queueEditRef.current = queueEditState

  const updateQueueEditSnapshot = useCallback(
    (nextState: QueueEditState | null) => {
      queueEditRef.current = nextState
      setQueueEditState(nextState)
    },
    [queueEditRef]
  )

  const currentEditingEntry = queueEditState
    ? (queuedPrompts.find(item => item.id === queueEditState.entryId) ?? null)
    : null

  const previousQueueKeyRef = useRef(activeQueueSessionKey)
  const isDrainingActiveRef = useRef(false)
  const entryFailureTracker = useRef(new Map<string, number>())
  const [drainRetrySequence, setDrainRetrySequence] = useState(0)

  const beginQueuedEdit = (targetEntry: QueuedPromptEntry) => {
    if (!activeQueueSessionKey || queueEditState) {
      return
    }

    updateQueueEditSnapshot({
      attachments: cloneAttachments(attachments),
      draft: draftRef.current,
      entryId: targetEntry.id,
      sessionKey: activeQueueSessionKey
    })

    loadIntoComposer(targetEntry.displayText ?? targetEntry.text, targetEntry.attachments)
    triggerHaptic('selection')
    focusInput()
  }

  const stepQueuedEdit = (directionOffset: -1 | 1) => {
    if (!queueEditState) {
      return false
    }

    const currentEntryIndex = queuedPrompts.findIndex(item => item.id === queueEditState.entryId)
    const targetEntryIndex = currentEntryIndex + directionOffset

    if (currentEntryIndex < 0 || targetEntryIndex < 0) {
      return currentEntryIndex >= 0
    }

    const isUpdated = updateQueuedPrompt(queueEditState.sessionKey, queueEditState.entryId, {
      attachments: cloneAttachments(attachments),
      text: draftRef.current
    })

    const targetPromptEntry = queuedPrompts[targetEntryIndex]

    if (targetPromptEntry) {
      updateQueueEditSnapshot({ ...queueEditState, entryId: targetPromptEntry.id })
      loadIntoComposer(targetPromptEntry.displayText ?? targetPromptEntry.text, targetPromptEntry.attachments)
    } else {
      updateQueueEditSnapshot(null)
      loadIntoComposer(queueEditState.draft, queueEditState.attachments)
    }

    triggerHaptic(isUpdated ? 'success' : 'selection')
    focusInput()
    return true
  }

  const exitQueuedEdit = (resolutionAction: 'cancel' | 'save'): boolean => {
    if (!queueEditState) {
      return false
    }

    if (resolutionAction === 'save') {
      const currentDraftContent = draftRef.current
      const clonedAttachments = cloneAttachments(attachments)

      if (!currentDraftContent.trim() && clonedAttachments.length === 0) {
        return false
      }

      const isSaved = updateQueuedPrompt(queueEditState.sessionKey, queueEditState.entryId, {
        attachments: clonedAttachments,
        text: currentDraftContent
      })
      triggerHaptic(isSaved ? 'success' : 'selection')
    } else {
      triggerHaptic('cancel')
    }

    updateQueueEditSnapshot(null)
    loadIntoComposer(queueEditState.draft, queueEditState.attachments)
    focusInput()
    return true
  }

  const queueCurrentDraft = useCallback(() => {
    const rawDraftText = draftRef.current

    if (!activeQueueSessionKey || (!rawDraftText.trim() && attachments.length === 0)) {
      return false
    }

    if (!enqueueQueuedPrompt(activeQueueSessionKey, { attachments, text: rawDraftText })) {
      return false
    }

    clearDraft()
    composerScope.attachments.clear()
    triggerHaptic('selection')
    return true
  }, [activeQueueSessionKey, attachments, clearDraft, composerScope.attachments, draftRef])

  const executeQueueDrain = useCallback(
    async (selectTargetEntry: (items: QueuedPromptEntry[]) => QueuedPromptEntry | undefined): Promise<boolean> => {
      if (isDrainingActiveRef.current || !activeQueueSessionKey) {
        return false
      }

      const sessionIdentifier = activeQueueSessionKey
      const runtimeIdentifier = sessionId ?? null
      const resolvedEntry = selectTargetEntry(getQueuedPrompts(sessionIdentifier))

      if (!resolvedEntry) {
        return false
      }

      isDrainingActiveRef.current = true

      try {
        const isDeliveryAccepted = await Promise.resolve(
          onSubmit(resolvedEntry.text, {
            attachments: resolvedEntry.attachments,
            ...(resolvedEntry.displayText ? { displayText: resolvedEntry.displayText } : {}),
            ...(resolvedEntry.displayKind ? { displayKind: resolvedEntry.displayKind } : {}),
            fromQueue: true,
            sessionId: runtimeIdentifier,
            storedSessionId: sessionIdentifier
          })
        )

        if (isDeliveryAccepted === false) {
          return false
        }

        entryFailureTracker.current.delete(resolvedEntry.id)
        removeQueuedPrompt(sessionIdentifier, resolvedEntry.id)
        resetBrowseState(runtimeIdentifier)
        unparkQueuedPrompts(sessionIdentifier)
        return true
      } finally {
        isDrainingActiveRef.current = false
      }
    },
    [activeQueueSessionKey, onSubmit, sessionId]
  )

  const identifyDrainHead = useCallback(
    (entries: QueuedPromptEntry[]) => {
      const activeEditingId = queueEditRef.current?.entryId
      return activeEditingId ? entries.find(item => item.id !== activeEditingId) : entries[0]
    },
    [queueEditRef]
  )

  const drainNextQueued = useCallback(() => executeQueueDrain(identifyDrainHead), [executeQueueDrain, identifyDrainHead])

  const sendQueuedNow = useCallback(
    (targetId: string) => {
      if (!activeQueueSessionKey || targetId === queueEditState?.entryId) {
        return false
      }

      if (busy) {
        promoteQueuedPrompt(activeQueueSessionKey, targetId)
        unparkQueuedPrompts(activeQueueSessionKey)
        triggerHaptic('selection')
        void Promise.resolve(onCancel())
        return true
      }

      entryFailureTracker.current.delete(targetId)
      return executeQueueDrain(items => items.find(e => e.id === targetId))
    },
    [activeQueueSessionKey, busy, executeQueueDrain, onCancel, queueEditState]
  )

  const steerQueuedNow = useCallback(
    async (targetId: string): Promise<boolean> => {
      if (!onSteer || !busy || !activeQueueSessionKey || targetId === queueEditRef.current?.entryId) {
        return false
      }

      const promptEntry = getQueuedPrompts(activeQueueSessionKey).find(e => e.id === targetId)
      if (!promptEntry || !isSteerableEntry(promptEntry)) {
        return false
      }

      triggerHaptic('submit')
      const isSteerAccepted = await Promise.resolve(onSteer(promptEntry.text))

      if (!isSteerAccepted) {
        return false
      }

      entryFailureTracker.current.delete(targetId)
      removeQueuedPrompt(activeQueueSessionKey, targetId)
      unparkQueuedPrompts(activeQueueSessionKey)
      return true
    },
    [activeQueueSessionKey, busy, onSteer, queueEditRef]
  )

  const autoDrainNext = useCallback(() => {
    if (busy || isQueueParked || isDrainingActiveRef.current || !activeQueueSessionKey) {
      return
    }

    const headPromptEntry = identifyDrainHead(queuedPrompts)
    if (!headPromptEntry || (entryFailureTracker.current.get(headPromptEntry.id) ?? 0) >= MAX_AUTO_DRAIN_ATTEMPTS) {
      return
    }

    let isOperationCancelled = false
    let retryTimeoutHandle: ReturnType<typeof setTimeout> | undefined

    const handleDrainFailure = () => {
      if (isOperationCancelled) {
        return
      }

      const failCount = (entryFailureTracker.current.get(headPromptEntry.id) ?? 0) + 1
      entryFailureTracker.current.set(headPromptEntry.id, failCount)

      if (failCount >= MAX_AUTO_DRAIN_ATTEMPTS) {
        notify({
          id: 'composer-queue-stuck',
          kind: 'error',
          message: t.composer.queueStuckBody,
          title: t.composer.queueStuckTitle
        })
      } else {
        retryTimeoutHandle = setTimeout(() => setDrainRetrySequence(seq => seq + 1), 750 * failCount)
      }
    }

    void executeQueueDrain(() => headPromptEntry)
      .then(wasDispatched => {
        if (!wasDispatched) {
          handleDrainFailure()
        }
      })
      .catch(handleDrainFailure)

    return () => {
      isOperationCancelled = true
      clearTimeout(retryTimeoutHandle)
    }
  }, [activeQueueSessionKey, busy, executeQueueDrain, identifyDrainHead, isQueueParked, queuedPrompts, t])

  useEffect(() => {
    const priorQueueKey = previousQueueKeyRef.current
    previousQueueKeyRef.current = activeQueueSessionKey

    if (queueSessionKey || !priorQueueKey || !activeQueueSessionKey || priorQueueKey === activeQueueSessionKey) {
      return
    }

    migrateQueuedPrompts(priorQueueKey, activeQueueSessionKey)
  }, [activeQueueSessionKey, queueSessionKey])

  useEffect(() => {
    if (areSessionsLoading) {
      return
    }

    if (shouldAutoDrain({ isBusy: busy, parked: isQueueParked, queueLength: queuedPrompts.length })) {
      return autoDrainNext()
    }
  }, [areSessionsLoading, autoDrainNext, busy, drainRetrySequence, isQueueParked, queuedPrompts.length])

  useEffect(() => {
    if (!queueEditState) {
      return
    }

    if (queueEditState.sessionKey === activeQueueSessionKey) {
      if (currentEditingEntry) {
        return
      }

      updateQueueEditSnapshot(null)
      loadIntoComposer(queueEditState.draft, queueEditState.attachments)
      return
    }

    updateQueueEditSnapshot(null)
  }, [activeQueueSessionKey, currentEditingEntry, loadIntoComposer, queueEditState, updateQueueEditSnapshot])

  return {
    beginQueuedEdit,
    drainNextQueued,
    editingQueuedPrompt: currentEditingEntry,
    exitQueuedEdit,
    queueCurrentDraft,
    queueEdit: queueEditState,
    queueParked: isQueueParked,
    queuedPrompts,
    sendQueuedNow,
    steerQueuedNow,
    stepQueuedEdit
  }
}

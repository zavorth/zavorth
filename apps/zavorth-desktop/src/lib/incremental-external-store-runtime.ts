import {
  AssistantRuntimeImpl,
  BaseAssistantRuntimeCore,
  ExternalStoreThreadListRuntimeCore,
  ExternalStoreThreadRuntimeCore,
  hasUpcomingMessage
} from '@assistant-ui/core/internal'
import {
  type AssistantRuntime,
  type ExternalStoreAdapter,
  fromThreadMessageLike,
  generateId,
  type ThreadMessage,
  useRuntimeAdapters
} from '@assistant-ui/react'
import { useEffect, useMemo, useState } from 'react'

const STATIC_EMPTY_SUGGESTIONS: readonly never[] = Object.freeze([])

function objectsShallowEqual(objA: object, objB: object): boolean {
  const keysA = Object.keys(objA)
  const keysB = Object.keys(objB)

  if (keysA.length !== keysB.length) {
    return false
  }

  for (const property of keysA) {
    if (objA[property as keyof typeof objA] !== objB[property as keyof typeof objB]) {
      return false
    }
  }

  return true
}

const resolveThreadListAdapter = (adapter: ExternalStoreAdapter) => adapter.adapters?.threadList ?? {}

function reconcileChangedMessages(
  repository: ExternalStoreThreadRuntimeCore['repository'],
  existingChain: readonly { message: ThreadMessage; parentId: string | null }[],
  incomingChain: readonly { message: ThreadMessage; parentId: string | null }[]
): boolean {
  if (existingChain.length !== incomingChain.length) {
    return false
  }

  const existingMap = new Map(existingChain.map(entry => [entry.message.id, entry]))

  for (const entry of incomingChain) {
    const matched = existingMap.get(entry.message.id)
    if (!matched) {
      return false
    }

    if (matched.message !== entry.message || matched.parentId !== entry.parentId) {
      repository.addOrUpdateMessage(entry.parentId, entry.message)
    }
  }

  return true
}

export function syncRepositoryIncrementally(
  runtimeCore: ExternalStoreThreadRuntimeCore,
  messageRepo: NonNullable<ExternalStoreAdapter['messageRepository']>
): readonly ThreadMessage[] {
  const underlyingRepository = (runtimeCore as unknown as { repository: ExternalStoreThreadRuntimeCore['repository'] })
    .repository
  const incomingList = messageRepo.messages
  const currentExport = underlyingRepository.export().messages
  const targetHeadId = messageRepo.headId ?? incomingList.at(-1)?.message.id ?? null

  const incomingMessageIds = new Set(incomingList.map(({ message }) => message.id))
  const isCompletelyDisjoint =
    currentExport.length > 0 && !currentExport.some(({ message }) => incomingMessageIds.has(message.id))

  if (!isCompletelyDisjoint && reconcileChangedMessages(underlyingRepository, currentExport, incomingList)) {
    if (underlyingRepository.headId !== targetHeadId) {
      underlyingRepository.resetHead(targetHeadId)
    }
    return underlyingRepository.getMessages()
  }

  if (isCompletelyDisjoint) {
    const reversedCurrent = [...currentExport].reverse()
    for (const { message } of reversedCurrent) {
      underlyingRepository.deleteMessage(message.id)
    }
  }

  for (const { message, parentId } of incomingList) {
    underlyingRepository.addOrUpdateMessage(parentId, message)
  }

  for (const { message } of underlyingRepository.export().messages) {
    if (!incomingMessageIds.has(message.id)) {
      underlyingRepository.deleteMessage(message.id)
    }
  }

  underlyingRepository.resetHead(targetHeadId)
  return underlyingRepository.getMessages()
}

class IncrementalExternalStoreThreadRuntimeCore extends ExternalStoreThreadRuntimeCore {
  override __internal_setAdapter(storeAdapter: ExternalStoreAdapter): void {
    if (!storeAdapter.messageRepository) {
      super.__internal_setAdapter(storeAdapter)
      return
    }

    const stateAccess = this as unknown as {
      _assistantOptimisticId: string | null
      _capabilities: object
      _messages: readonly ThreadMessage[]
      _notifyEventSubscribers: (eventName: string, payload: object) => void
      _notifySubscribers: () => void
      _store?: ExternalStoreAdapter
    }

    if (stateAccess._store === storeAdapter) {
      return
    }

    const isRunning = storeAdapter.isRunning ?? false
    const targetDisabled = storeAdapter.isDisabled ?? false
    const disabledStateModified = this.isDisabled !== targetDisabled
    this.isDisabled = targetDisabled

    const priorAdapter = stateAccess._store
    stateAccess._store = storeAdapter

    let hasObservableMutation = disabledStateModified

    if (this.extras !== storeAdapter.extras) {
      this.extras = storeAdapter.extras
      hasObservableMutation = true
    }

    const candidateSuggestions = storeAdapter.suggestions ?? STATIC_EMPTY_SUGGESTIONS
    if (!objectsShallowEqual(this.suggestions, candidateSuggestions)) {
      this.suggestions = candidateSuggestions
      hasObservableMutation = true
    }

    const candidateCapabilities = {
      switchToBranch: storeAdapter.setMessages !== undefined,
      switchBranchDuringRun: false,
      edit: storeAdapter.onEdit !== undefined,
      reload: storeAdapter.onReload !== undefined,
      cancel: storeAdapter.onCancel !== undefined,
      speech: storeAdapter.adapters?.speech !== undefined,
      dictation: storeAdapter.adapters?.dictation !== undefined,
      voice: storeAdapter.adapters?.voice !== undefined,
      unstable_copy: storeAdapter.unstable_capabilities?.copy !== false,
      attachments: Boolean(storeAdapter.adapters?.attachments),
      feedback: Boolean(storeAdapter.adapters?.feedback),
      queue: false
    }

    if (!objectsShallowEqual(stateAccess._capabilities, candidateCapabilities)) {
      stateAccess._capabilities = candidateCapabilities
      hasObservableMutation = true
    }

    const isPriorIdentical =
      priorAdapter &&
      priorAdapter.isRunning === storeAdapter.isRunning &&
      priorAdapter.messageRepository === storeAdapter.messageRepository

    if (isPriorIdentical) {
      if (hasObservableMutation) {
        stateAccess._notifySubscribers()
      }
      return
    }

    if (stateAccess._assistantOptimisticId) {
      this.repository.deleteMessage(stateAccess._assistantOptimisticId)
      stateAccess._assistantOptimisticId = null
    }

    const syncedMessages = syncRepositoryIncrementally(this, storeAdapter.messageRepository)
    if (syncedMessages.length > 0) {
      this.ensureInitialized()
    }

    if ((priorAdapter?.isRunning ?? false) !== (storeAdapter.isRunning ?? false)) {
      stateAccess._notifyEventSubscribers(storeAdapter.isRunning ? 'runStart' : 'runEnd', {})
    }

    if (hasUpcomingMessage(isRunning, syncedMessages)) {
      const generatedOptimisticId = generateId()
      this.repository.addOrUpdateMessage(
        syncedMessages.at(-1)?.id ?? null,
        fromThreadMessageLike(
          { role: 'assistant', content: [], metadata: { isOptimistic: true } },
          generatedOptimisticId,
          { type: 'running' }
        )
      )
      stateAccess._assistantOptimisticId = generatedOptimisticId
    }

    this.repository.resetHead(stateAccess._assistantOptimisticId ?? syncedMessages.at(-1)?.id ?? null)
    stateAccess._messages = this.repository.getMessages()
    stateAccess._notifySubscribers()
  }
}

export class IncrementalExternalStoreRuntimeCore extends BaseAssistantRuntimeCore {
  readonly threads: ExternalStoreThreadListRuntimeCore

  constructor(adapter: ExternalStoreAdapter) {
    super()
    this.threads = new ExternalStoreThreadListRuntimeCore(
      resolveThreadListAdapter(adapter),
      () => new IncrementalExternalStoreThreadRuntimeCore(this._contextProvider, adapter)
    )
  }

  setAdapter(nextAdapter: ExternalStoreAdapter): void {
    this.threads.__internal_setAdapter(resolveThreadListAdapter(nextAdapter))
    this.threads.getMainThreadRuntimeCore().__internal_setAdapter(nextAdapter)
  }
}

export function useIncrementalExternalStoreRuntime<TMessage extends ThreadMessage>(
  storeAdapter: ExternalStoreAdapter<TMessage>
): AssistantRuntime {
  const [runtimeInstance] = useState(
    () => new IncrementalExternalStoreRuntimeCore(storeAdapter as ExternalStoreAdapter)
  )

  useEffect(() => {
    runtimeInstance.setAdapter(storeAdapter as ExternalStoreAdapter)
  }, [runtimeInstance, storeAdapter])

  const contextAdapters = useRuntimeAdapters()
  const modelContext = contextAdapters?.modelContext

  useEffect(() => {
    if (!modelContext) {
      return undefined
    }
    return runtimeInstance.registerModelContextProvider(modelContext)
  }, [modelContext, runtimeInstance])

  return useMemo(() => new AssistantRuntimeImpl(runtimeInstance), [runtimeInstance])
}

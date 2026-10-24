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

const IMMUTABLE_EMPTY_LIST = Object.freeze([])

const objectsShallowMatch = (first: object, second: object): boolean => {
  const keysA = Object.keys(first)
  if (keysA.length !== Object.keys(second).length) {
    return false
  }

  for (const k of keysA) {
    if (first[k as keyof typeof first] !== second[k as keyof typeof second]) {
      return false
    }
  }

  return true
}

const resolveThreadListAdapter = (store: ExternalStoreAdapter) => store.adapters?.threadList ?? {}

function synchronizeMessageDiffs(
  targetRepository: ExternalStoreThreadRuntimeCore['repository'],
  currentEntries: readonly { message: ThreadMessage; parentId: string | null }[],
  incomingEntries: readonly { message: ThreadMessage; parentId: string | null }[]
): boolean {
  if (currentEntries.length !== incomingEntries.length) {
    return false
  }

  const indexLookup = new Map(currentEntries.map(e => [e.message.id, e]))

  for (const item of incomingEntries) {
    const existingMatch = indexLookup.get(item.message.id)
    if (!existingMatch) {
      return false
    }

    if (existingMatch.message !== item.message || existingMatch.parentId !== item.parentId) {
      targetRepository.addOrUpdateMessage(item.parentId, item.message)
    }
  }

  return true
}

export function syncRepositoryIncrementally(
  runtimeInstance: ExternalStoreThreadRuntimeCore,
  messageRepository: NonNullable<ExternalStoreAdapter['messageRepository']>
): readonly ThreadMessage[] {
  const repo = (runtimeInstance as unknown as { repository: ExternalStoreThreadRuntimeCore['repository'] }).repository
  const incomingItems = messageRepository.messages
  const currentItems = repo.export().messages
  const designatedHead = messageRepository.headId ?? incomingItems.at(-1)?.message.id ?? null

  const incomingIds = new Set(incomingItems.map(i => i.message.id))
  const isDisjointSwitch = currentItems.length > 0 && !currentItems.some(i => incomingIds.has(i.message.id))

  if (!isDisjointSwitch && synchronizeMessageDiffs(repo, currentItems, incomingItems)) {
    if (repo.headId !== designatedHead) {
      repo.resetHead(designatedHead)
    }
    return repo.getMessages()
  }

  if (isDisjointSwitch) {
    for (const item of [...currentItems].reverse()) {
      repo.deleteMessage(item.message.id)
    }
  }

  for (const item of incomingItems) {
    repo.addOrUpdateMessage(item.parentId, item.message)
  }

  for (const item of repo.export().messages) {
    if (!incomingIds.has(item.message.id)) {
      repo.deleteMessage(item.message.id)
    }
  }

  repo.resetHead(designatedHead)
  return repo.getMessages()
}

class CustomThreadRuntimeCore extends ExternalStoreThreadRuntimeCore {
  override __internal_setAdapter(store: ExternalStoreAdapter): void {
    if (!store.messageRepository) {
      super.__internal_setAdapter(store)
      return
    }

    const stateAccess = this as unknown as {
      _assistantOptimisticId: string | null
      _capabilities: object
      _messages: readonly ThreadMessage[]
      _notifyEventSubscribers: (evt: string, payload: object) => void
      _notifySubscribers: () => void
      _store?: ExternalStoreAdapter
    }

    if (stateAccess._store === store) {
      return
    }

    const isRunningState = store.isRunning ?? false
    const newDisabled = store.isDisabled ?? false
    const disabledStateShift = this.isDisabled !== newDisabled
    this.isDisabled = newDisabled

    const previousStore = stateAccess._store
    stateAccess._store = store

    let hasObservableMutations = disabledStateShift

    if (this.extras !== store.extras) {
      this.extras = store.extras
      hasObservableMutations = true
    }

    const suggestionsCollection = store.suggestions ?? IMMUTABLE_EMPTY_LIST
    if (!objectsShallowMatch(this.suggestions, suggestionsCollection)) {
      this.suggestions = suggestionsCollection
      hasObservableMutations = true
    }

    const compiledCapabilities = {
      attachments: Boolean(store.adapters?.attachments),
      cancel: store.onCancel !== undefined,
      dictation: store.adapters?.dictation !== undefined,
      edit: store.onEdit !== undefined,
      feedback: Boolean(store.adapters?.feedback),
      queue: false,
      reload: store.onReload !== undefined,
      speech: store.adapters?.speech !== undefined,
      switchBranchDuringRun: false,
      switchToBranch: store.setMessages !== undefined,
      unstable_copy: store.unstable_capabilities?.copy !== false,
      voice: store.adapters?.voice !== undefined
    }

    if (!objectsShallowMatch(stateAccess._capabilities, compiledCapabilities)) {
      stateAccess._capabilities = compiledCapabilities
      hasObservableMutations = true
    }

    if (
      previousStore &&
      previousStore.isRunning === store.isRunning &&
      previousStore.messageRepository === store.messageRepository
    ) {
      if (hasObservableMutations) {
        stateAccess._notifySubscribers()
      }
      return
    }

    if (stateAccess._assistantOptimisticId) {
      this.repository.deleteMessage(stateAccess._assistantOptimisticId)
      stateAccess._assistantOptimisticId = null
    }

    const resolvedMessages = syncRepositoryIncrementally(this, store.messageRepository)

    if (resolvedMessages.length > 0) {
      this.ensureInitialized()
    }

    if ((previousStore?.isRunning ?? false) !== (store.isRunning ?? false)) {
      stateAccess._notifyEventSubscribers(store.isRunning ? 'runStart' : 'runEnd', {})
    }

    if (hasUpcomingMessage(isRunningState, resolvedMessages)) {
      const generatedOptimisticId = generateId()
      this.repository.addOrUpdateMessage(
        resolvedMessages.at(-1)?.id ?? null,
        fromThreadMessageLike(
          { content: [], metadata: { isOptimistic: true }, role: 'assistant' },
          generatedOptimisticId,
          { type: 'running' }
        )
      )
      stateAccess._assistantOptimisticId = generatedOptimisticId
    }

    this.repository.resetHead(stateAccess._assistantOptimisticId ?? resolvedMessages.at(-1)?.id ?? null)
    stateAccess._messages = this.repository.getMessages()
    stateAccess._notifySubscribers()
  }
}

export class IncrementalExternalStoreRuntimeCore extends BaseAssistantRuntimeCore {
  threads: ExternalStoreThreadListRuntimeCore

  constructor(adapter: ExternalStoreAdapter) {
    super()

    this.threads = new ExternalStoreThreadListRuntimeCore(
      resolveThreadListAdapter(adapter),
      () => new CustomThreadRuntimeCore(this._contextProvider, adapter)
    )
  }

  setAdapter(adapter: ExternalStoreAdapter): void {
    this.threads.__internal_setAdapter(resolveThreadListAdapter(adapter))
    this.threads.getMainThreadRuntimeCore().__internal_setAdapter(adapter)
  }
}

export function useIncrementalExternalStoreRuntime<T extends ThreadMessage>(
  store: ExternalStoreAdapter<T>
): AssistantRuntime {
  const [runtimeCore] = useState(() => new IncrementalExternalStoreRuntimeCore(store as ExternalStoreAdapter))

  useEffect(() => {
    runtimeCore.setAdapter(store as ExternalStoreAdapter)
  }, [runtimeCore, store])

  const { modelContext } = useRuntimeAdapters() ?? {}

  useEffect(() => {
    if (!modelContext) {
      return undefined
    }

    return runtimeCore.registerModelContextProvider(modelContext)
  }, [modelContext, runtimeCore])

  return useMemo(() => new AssistantRuntimeImpl(runtimeCore), [runtimeCore])
}

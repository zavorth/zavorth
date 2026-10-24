import { atom, computed } from 'nanostores'

type StoreUpdater<T> = T | ((current: T) => T)

interface WritableStoreContract<T> {
  get: () => T
  set: (value: T) => void
}

const DEFAULT_CONSOLE_PANE_HEIGHT = 240

export interface ConsoleEntry {
  id: number
  level: number
  line?: number
  message: string
  source?: string
}

export interface ConsoleEntryInput {
  level: number
  line?: number
  message: string
  source?: string
}

function applyStoreUpdate<T>(targetStore: WritableStoreContract<T>, updateValue: StoreUpdater<T>): void {
  targetStore.set(
    typeof updateValue === 'function'
      ? (updateValue as (current: T) => T)(targetStore.get())
      : updateValue
  )
}

export function createPreviewConsoleState() {
  const $height = atom(DEFAULT_CONSOLE_PANE_HEIGHT)
  const $logs = atom<ConsoleEntry[]>([])
  const $logCount = computed($logs, logEntries => logEntries.length)
  const $open = atom(false)
  const $selectedLogIds = atom<ReadonlySet<number>>(new Set())
  let logIdSequence = 0

  return {
    $height,
    $logCount,
    $logs,
    $open,
    $selectedLogIds,
    append(entry: ConsoleEntryInput) {
      $logs.set([...$logs.get().slice(-199), { ...entry, id: ++logIdSequence }])
    },
    clear() {
      $logs.set([])
      $selectedLogIds.set(new Set())
    },
    clearSelection() {
      if ($selectedLogIds.get().size === 0) {
        return
      }
      $selectedLogIds.set(new Set())
    },
    reset() {
      logIdSequence = 0
      $logs.set([])
      $selectedLogIds.set(new Set())
    },
    setHeight(nextHeight: StoreUpdater<number>) {
      applyStoreUpdate($height, nextHeight)
    },
    setOpen(nextOpen: StoreUpdater<boolean>) {
      applyStoreUpdate($open, nextOpen)
    },
    toggleSelection(id: number) {
      const updated = new Set($selectedLogIds.get())
      if (!updated.delete(id)) {
        updated.add(id)
      }
      $selectedLogIds.set(updated)
    }
  }
}

export type PreviewConsoleState = ReturnType<typeof createPreviewConsoleState>

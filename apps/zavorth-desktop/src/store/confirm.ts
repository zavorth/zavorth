import { atom } from 'nanostores'

export interface ConfirmRequest {
  title: string
  description?: string
  confirmLabel?: string
  busyLabel?: string
  doneLabel?: string
  details?: { label: string; value: string }[]
  onConfirm?: () => Promise<void>
  cancelLabel?: string
  destructive?: boolean
}

export interface PendingConfirm extends ConfirmRequest {
  id: number
  resolve: (confirmed: boolean) => void
  phase?: 'running' | 'done'
}

export const $confirmRequest = atom<null | PendingConfirm>(null)
let autoIncrementRequestId = 0

export function confirm(options: ConfirmRequest): Promise<boolean> {
  const currentAsk = $confirmRequest.get()

  if (currentAsk?.phase) {
    return Promise.resolve(false)
  }

  settleConfirm(false)

  return new Promise<boolean>(resolveCallback => {
    autoIncrementRequestId += 1
    $confirmRequest.set({
      ...options,
      id: autoIncrementRequestId,
      resolve: resolveCallback
    })
  })
}

export async function runConfirm(pendingTarget: PendingConfirm): Promise<void> {
  const activePrompt = $confirmRequest.get()

  if (activePrompt !== pendingTarget || pendingTarget.phase) {
    return
  }

  if (!pendingTarget.onConfirm) {
    settleConfirm(true, pendingTarget)
    return
  }

  pendingTarget.phase = 'running'

  try {
    await pendingTarget.onConfirm()
    pendingTarget.phase = 'done'
  } catch (error) {
    delete pendingTarget.phase
    throw error
  }
}

export function settleConfirm(confirmedDecision: boolean, specificPrompt?: PendingConfirm): void {
  const currentPrompt = $confirmRequest.get()

  if (
    !currentPrompt ||
    currentPrompt.phase === 'running' ||
    (specificPrompt && currentPrompt !== specificPrompt)
  ) {
    return
  }

  $confirmRequest.set(null)
  currentPrompt.resolve(confirmedDecision)
}

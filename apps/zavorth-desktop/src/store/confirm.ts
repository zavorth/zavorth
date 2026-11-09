import { atom } from 'nanostores'

export interface ConfirmRequest {
  readonly title: string
  readonly description?: string
  readonly confirmLabel?: string
  readonly busyLabel?: string
  readonly doneLabel?: string
  readonly details?: readonly { readonly label: string; readonly value: string }[]
  readonly onConfirm?: () => Promise<void>
  readonly cancelLabel?: string
  readonly destructive?: boolean
}

export interface PendingConfirm extends ConfirmRequest {
  readonly id: number
  readonly resolve: (confirmed: boolean) => void
  phase?: 'running' | 'done'
}

export const $confirmRequest = atom<PendingConfirm | null>(null)
let autoIncrementRequestId = 0

export class ConfirmationModalCoordinator {
  public static promptUser(request: ConfirmRequest): Promise<boolean> {
    const currentActive = $confirmRequest.get()

    if (currentActive?.phase) {
      return Promise.resolve(false)
    }

    this.settle(false)

    return new Promise<boolean>(resolve => {
      autoIncrementRequestId += 1
      const pending: PendingConfirm = {
        ...request,
        id: autoIncrementRequestId,
        resolve
      }
      $confirmRequest.set(pending)
    })
  }

  public static async executeConfirmation(pendingInstance: PendingConfirm): Promise<void> {
    const active = $confirmRequest.get()

    if (active !== pendingInstance || pendingInstance.phase) {
      return
    }

    if (!pendingInstance.onConfirm) {
      this.settle(true, pendingInstance)
      return
    }

    pendingInstance.phase = 'running'
    $confirmRequest.set({ ...pendingInstance })

    try {
      await pendingInstance.onConfirm()
      pendingInstance.phase = 'done'
      $confirmRequest.set({ ...pendingInstance })
    } catch (executionError) {
      delete pendingInstance.phase
      $confirmRequest.set({ ...pendingInstance })
      throw executionError
    }
  }

  public static settle(confirmed: boolean, targetInstance?: PendingConfirm): void {
    const active = $confirmRequest.get()

    if (!active || active.phase === 'running') {
      return
    }

    if (targetInstance && active !== targetInstance) {
      return
    }

    $confirmRequest.set(null)
    active.resolve(confirmed)
  }
}

export function confirm(request: ConfirmRequest): Promise<boolean> {
  return ConfirmationModalCoordinator.promptUser(request)
}

export async function runConfirm(pending: PendingConfirm): Promise<void> {
  return ConfirmationModalCoordinator.executeConfirmation(pending)
}

export function settleConfirm(confirmed: boolean, expected?: PendingConfirm): void {
  ConfirmationModalCoordinator.settle(confirmed, expected)
}

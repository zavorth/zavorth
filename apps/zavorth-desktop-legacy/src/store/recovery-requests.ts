import { atom, type WritableAtom } from 'nanostores'

export interface RouteRequest {
  readonly seq: number
  readonly path: string
}

export class RecoveryIntentCoordinator {
  private sequenceCounter = 0
  private readonly routeAtom: WritableAtom<RouteRequest | null>
  private readonly restartAtom: WritableAtom<number>

  constructor(
    routeAtom: WritableAtom<RouteRequest | null>,
    restartAtom: WritableAtom<number>
  ) {
    this.routeAtom = routeAtom
    this.restartAtom = restartAtom
  }

  public dispatchRoute(targetHashPath: string): void {
    this.sequenceCounter += 1
    this.routeAtom.set({
      seq: this.sequenceCounter,
      path: targetHashPath
    })
  }

  public dispatchBackendRestart(): void {
    this.restartAtom.set(this.restartAtom.get() + 1)
  }
}

export const $routeRequest = atom<RouteRequest | null>(null)
export const $backendRestartRequest = atom<number>(0)

const recoveryCoordinator = new RecoveryIntentCoordinator($routeRequest, $backendRestartRequest)

export function requestRoute(path: string): void {
  recoveryCoordinator.dispatchRoute(path)
}

export function requestBackendRestart(): void {
  recoveryCoordinator.dispatchBackendRestart()
}

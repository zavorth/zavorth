import { atom, type WritableAtom } from 'nanostores'
import type { CronJob } from '@/types/zavorth'

export interface CronJobsRequest {
  readonly generation: number
  readonly scope: string
}

export interface CronJobsScopeToken {
  readonly generation: number
  readonly scope: string
}

export class CronSchedulingCoordinator {
  private requestGeneration = 0
  private scopeGeneration = 0
  private activeScope = ''

  private readonly jobsAtom: WritableAtom<CronJob[]>

  constructor(jobsAtom: WritableAtom<CronJob[]>) {
    this.jobsAtom = jobsAtom
  }

  private switchScopeIfNecessary(targetScope: string): void {
    if (this.activeScope === targetScope) {
      return
    }
    this.activeScope = targetScope
    this.requestGeneration += 1
    this.scopeGeneration += 1
  }

  public allocateRequestToken(targetScope: string): CronJobsRequest {
    this.switchScopeIfNecessary(targetScope)
    this.requestGeneration += 1
    return { generation: this.requestGeneration, scope: targetScope }
  }

  public allocateActionToken(targetScope: string): CronJobsScopeToken {
    this.switchScopeIfNecessary(targetScope)
    return { generation: this.scopeGeneration, scope: targetScope }
  }

  public isScopeValid(token: CronJobsScopeToken): boolean {
    return token.scope === this.activeScope && token.generation === this.scopeGeneration
  }

  public isRequestValid(request: CronJobsRequest): boolean {
    return request.scope === this.activeScope && request.generation === this.requestGeneration
  }

  public invalidateAllPending(): void {
    this.requestGeneration += 1
    this.scopeGeneration += 1
  }

  public commitRequest(request: CronJobsRequest, incomingJobs: CronJob[]): boolean {
    if (!this.isRequestValid(request)) {
      return false
    }

    this.requestGeneration += 1
    this.jobsAtom.set(incomingJobs)
    return true
  }

  public replaceJobs(incomingJobs: CronJob[]): void {
    this.requestGeneration += 1
    this.jobsAtom.set(incomingJobs)
  }

  public mutateJobs(transformer: (current: CronJob[]) => CronJob[]): void {
    this.requestGeneration += 1
    const current = this.jobsAtom.get()
    this.jobsAtom.set(transformer(current))
  }
}

export const $cronJobs = atom<CronJob[]>([])
export const $cronFocusJobId = atom<null | string>(null)
export const $cronReviewRequest = atom<number>(0)

const coordinator = new CronSchedulingCoordinator($cronJobs)

export function beginCronJobsRequest(scope: string): CronJobsRequest {
  return coordinator.allocateRequestToken(scope)
}

export function beginCronJobsAction(scope: string): CronJobsScopeToken {
  return coordinator.allocateActionToken(scope)
}

export function isCronJobsScopeCurrent(token: CronJobsScopeToken): boolean {
  return coordinator.isScopeValid(token)
}

export function isCronJobsRequestCurrent(request: CronJobsRequest): boolean {
  return coordinator.isRequestValid(request)
}

export function invalidateCronJobsRequests(): void {
  coordinator.invalidateAllPending()
}

export function commitCronJobsRequest(request: CronJobsRequest, jobs: CronJob[]): boolean {
  return coordinator.commitRequest(request, jobs)
}

export const setCronJobs = (jobs: CronJob[]): void => {
  coordinator.replaceJobs(jobs)
}

export const updateCronJobs = (fn: (jobs: CronJob[]) => CronJob[]): void => {
  coordinator.mutateJobs(fn)
}

export const setCronFocusJobId = (id: null | string): void => {
  $cronFocusJobId.set(id)
}

export const requestCronReview = (): void => {
  $cronReviewRequest.set($cronReviewRequest.get() + 1)
}

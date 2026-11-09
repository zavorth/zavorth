import { beforeEach, describe, expect, it } from 'vitest'
import {
  $cronJobs,
  beginCronJobsRequest,
  commitCronJobsRequest,
  setCronJobs,
  updateCronJobs
} from './cron'

describe('CronSchedulingCoordinator optimistic fencing', () => {
  const jobAlpha = { id: 'cron-job-alpha' } as never
  const jobBeta = { id: 'cron-job-beta' } as never

  beforeEach(() => {
    setCronJobs([])
  })

  it('rejects stale request completions when superseded by newer generations', () => {
    const staleRequest = beginCronJobsRequest('global-scope')
    const freshRequest = beginCronJobsRequest('global-scope')

    expect(commitCronJobsRequest(freshRequest, [jobBeta])).toBe(true)
    expect(commitCronJobsRequest(staleRequest, [jobAlpha])).toBe(false)
    expect($cronJobs.get()).toEqual([jobBeta])
  })

  it('invalidates inflight requests when switching profile scopes', () => {
    const workplaceScope = beginCronJobsRequest('workplace-profile')
    beginCronJobsRequest('personal-profile')

    expect(commitCronJobsRequest(workplaceScope, [jobAlpha])).toBe(false)
    expect($cronJobs.get()).toEqual([])
  })

  it('drops inflight asynchronous updates after local optimistic mutations', () => {
    const backgroundPoll = beginCronJobsRequest('global-scope')

    updateCronJobs(() => [jobBeta])

    expect(commitCronJobsRequest(backgroundPoll, [jobAlpha])).toBe(false)
    expect($cronJobs.get()).toEqual([jobBeta])
  })
})

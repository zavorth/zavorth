import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  $offlineJobs,
  $offlineQueueStats,
  $pendingOfflineJobs,
  enqueueOfflineMessage,
  flushOfflineQueue,
  loadOfflineJobs
} from './session-lifecycle'
import type { OfflineQueueJob } from '@/domain/session/SessionBundleModel'

describe('session-lifecycle store', () => {
  beforeEach(() => {
    $offlineJobs.set([])
  })

  it('computes stats and pending jobs accurately', () => {
    const jobs: OfflineQueueJob[] = [
      {
        id: 'j-1',
        sessionId: 's-1',
        turnIndex: 0,
        prompt: 'test 1',
        status: 'queued',
        retryCount: 0,
        maxRetries: 5,
        createdAt: 1000,
        updatedAt: 1000
      },
      {
        id: 'j-2',
        sessionId: 's-1',
        turnIndex: 1,
        prompt: 'test 2',
        status: 'syncing',
        retryCount: 1,
        maxRetries: 5,
        createdAt: 1001,
        updatedAt: 1001
      },
      {
        id: 'j-3',
        sessionId: 's-1',
        turnIndex: 2,
        prompt: 'test 3',
        status: 'delivered',
        retryCount: 0,
        maxRetries: 5,
        createdAt: 1002,
        updatedAt: 1002
      }
    ]

    $offlineJobs.set(jobs)
    expect($pendingOfflineJobs.get().length).toBe(2)
    const stats = $offlineQueueStats.get()
    expect(stats.queued).toBe(1)
    expect(stats.syncing).toBe(1)
    expect(stats.delivered).toBe(1)
    expect(stats.total).toBe(3)
  })

  it('enqueues offline message and appends to $offlineJobs', async () => {
    // window.zavorthDesktop is undefined in node environment, falls back cleanly
    const job = await enqueueOfflineMessage('session-fallback', 'Fallback prompt')
    expect(job).not.toBeNull()
    expect(job?.prompt).toBe('Fallback prompt')
    expect($offlineJobs.get().length).toBe(1)
  })

  it('flushes pending queue invoking dispatch function sequentially', async () => {
    const jobs: OfflineQueueJob[] = [
      {
        id: 'j-sync-1',
        sessionId: 's-1',
        turnIndex: 0,
        prompt: 'msg 1',
        status: 'queued',
        retryCount: 0,
        maxRetries: 5,
        createdAt: 1000,
        updatedAt: 1000
      },
      {
        id: 'j-sync-2',
        sessionId: 's-1',
        turnIndex: 1,
        prompt: 'msg 2',
        status: 'queued',
        retryCount: 0,
        maxRetries: 5,
        createdAt: 1001,
        updatedAt: 1001
      }
    ]
    $offlineJobs.set(jobs)

    const dispatchedPrompts: string[] = []
    const dispatchFn = vi.fn(async (job: OfflineQueueJob) => {
      dispatchedPrompts.push(job.prompt)
      return true
    })

    const result = await flushOfflineQueue(dispatchFn)
    expect(result.successCount).toBe(2)
    expect(result.failureCount).toBe(0)
    expect(dispatchedPrompts).toEqual(['msg 1', 'msg 2'])
  })
})

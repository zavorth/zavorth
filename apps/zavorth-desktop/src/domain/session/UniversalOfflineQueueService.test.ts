import { describe, expect, it } from 'vitest'
import { InMemoryOfflineQueuePort, UniversalOfflineQueueService } from './UniversalOfflineQueueService'

describe('UniversalOfflineQueueService', () => {
  it('enqueues offline jobs with initial queued status and increments turnIndex', async () => {
    const service = new UniversalOfflineQueueService()
    const job1 = await service.enqueue({ sessionId: 'session-1', prompt: 'First prompt' })
    const job2 = await service.enqueue({ sessionId: 'session-1', prompt: 'Second prompt' })

    expect(job1.status).toBe('queued')
    expect(job1.turnIndex).toBe(0)
    expect(job2.turnIndex).toBe(1)
    expect(service.listPending('session-1').length).toBe(2)
  })

  it('progresses job lifecycle through syncing to delivered', async () => {
    const service = new UniversalOfflineQueueService()
    const job = await service.enqueue({ sessionId: 'session-1', prompt: 'Sync prompt' })

    const syncing = await service.markSyncing(job.id)
    expect(syncing.status).toBe('syncing')

    const delivered = await service.markDelivered(job.id)
    expect(delivered.status).toBe('delivered')
    expect(service.listPending('session-1').length).toBe(0)
  })

  it('increments retryCount on failure and marks failed when maxRetries reached', async () => {
    const service = new UniversalOfflineQueueService()
    const job = await service.enqueue({ sessionId: 'session-1', prompt: 'Flaky prompt' })

    let current = job
    for (let i = 0; i < 5; i++) {
      current = await service.markFailed(job.id, 'Network timeout')
    }

    expect(current.status).toBe('failed')
    expect(current.retryCount).toBe(5)
    expect(current.lastError).toBe('Network timeout')
  })

  it('allows retrying failed job and resets status to queued', async () => {
    const service = new UniversalOfflineQueueService()
    const job = await service.enqueue({ sessionId: 'session-1', prompt: 'Prompt to retry' })
    await service.markFailed(job.id, 'Simulated failure')

    const retried = await service.retry(job.id)
    expect(retried.status).toBe('queued')
  })

  it('persists through port and reloads accurately', async () => {
    const port = new InMemoryOfflineQueuePort()
    const service1 = new UniversalOfflineQueueService(port)
    await service1.enqueue({ sessionId: 'session-2', prompt: 'Persistent prompt' })

    const service2 = new UniversalOfflineQueueService(port)
    expect(service2.listJobs('session-2').length).toBe(1)
    expect(service2.listJobs('session-2')[0].prompt).toBe('Persistent prompt')
  })
})

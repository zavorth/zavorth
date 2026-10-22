import {
  type OfflineQueueJob,
  OfflineQueueJobSchema
} from './SessionBundleModel'

export interface UniversalOfflineQueuePort {
  load(): Promise<OfflineQueueJob[]> | OfflineQueueJob[]
  save(jobs: OfflineQueueJob[]): Promise<void> | void
}

export class InMemoryOfflineQueuePort implements UniversalOfflineQueuePort {
  private jobs: OfflineQueueJob[] = []

  public load(): OfflineQueueJob[] {
    return [...this.jobs]
  }

  public save(jobs: OfflineQueueJob[]): void {
    this.jobs = [...jobs]
  }
}

export class UniversalOfflineQueueService {
  private memoryJobs: Map<string, OfflineQueueJob> = new Map()

  constructor(private readonly port: UniversalOfflineQueuePort = new InMemoryOfflineQueuePort()) {
    const existing = this.port.load()
    if (Array.isArray(existing)) {
      for (const job of existing) {
        this.memoryJobs.set(job.id, job)
      }
    }
  }

  public async reload(): Promise<void> {
    const existing = await this.port.load()
    this.memoryJobs.clear()
    for (const job of existing) {
      this.memoryJobs.set(job.id, job)
    }
  }

  public async enqueue(params: {
    sessionId: string
    prompt: string
    turnIndex?: number
  }): Promise<OfflineQueueJob> {
    const now = Date.now()
    const id = `job_${now}_${Math.random().toString(36).substring(2, 9)}`

    // Determine turnIndex based on existing session jobs if omitted
    const existingSessionJobs = this.listJobs(params.sessionId)
    const turnIndex = params.turnIndex ?? existingSessionJobs.length

    const job: OfflineQueueJob = OfflineQueueJobSchema.parse({
      id,
      sessionId: params.sessionId,
      turnIndex,
      prompt: params.prompt.trim(),
      status: 'queued',
      retryCount: 0,
      maxRetries: 5,
      createdAt: now,
      updatedAt: now
    })

    this.memoryJobs.set(id, job)
    await this.persist()
    return job
  }

  public listJobs(sessionId?: string): OfflineQueueJob[] {
    const all = Array.from(this.memoryJobs.values())
    const filtered = sessionId ? all.filter(j => j.sessionId === sessionId) : all
    return filtered.sort((a, b) => a.createdAt - b.createdAt)
  }

  public listPending(sessionId?: string): OfflineQueueJob[] {
    return this.listJobs(sessionId).filter(j => j.status === 'queued' || j.status === 'syncing')
  }

  public async markSyncing(jobId: string): Promise<OfflineQueueJob> {
    const job = this.getJobOrThrow(jobId)
    if (job.status === 'delivered') {
      throw new Error(`Cannot sync already delivered job: ${jobId}`)
    }

    const updated: OfflineQueueJob = {
      ...job,
      status: 'syncing',
      updatedAt: Date.now(),
      lastAttemptAt: Date.now()
    }

    this.memoryJobs.set(jobId, updated)
    await this.persist()
    return updated
  }

  public async markDelivered(jobId: string): Promise<OfflineQueueJob> {
    const job = this.getJobOrThrow(jobId)
    const updated: OfflineQueueJob = {
      ...job,
      status: 'delivered',
      updatedAt: Date.now()
    }

    this.memoryJobs.set(jobId, updated)
    await this.persist()
    return updated
  }

  public async markFailed(jobId: string, error: string): Promise<OfflineQueueJob> {
    const job = this.getJobOrThrow(jobId)
    const newRetryCount = job.retryCount + 1
    const isExhausted = newRetryCount >= job.maxRetries

    const updated: OfflineQueueJob = {
      ...job,
      status: isExhausted ? 'failed' : 'queued',
      retryCount: newRetryCount,
      lastError: error,
      updatedAt: Date.now(),
      lastAttemptAt: Date.now()
    }

    this.memoryJobs.set(jobId, updated)
    await this.persist()
    return updated
  }

  public async retry(jobId: string): Promise<OfflineQueueJob> {
    const job = this.getJobOrThrow(jobId)
    if (job.status === 'delivered') {
      throw new Error(`Cannot retry already delivered job: ${jobId}`)
    }

    const updated: OfflineQueueJob = {
      ...job,
      status: 'queued',
      updatedAt: Date.now()
    }

    this.memoryJobs.set(jobId, updated)
    await this.persist()
    return updated
  }

  public async clear(sessionId?: string, onlyCompleted = true): Promise<number> {
    let removedCount = 0
    for (const [id, job] of Array.from(this.memoryJobs.entries())) {
      if (sessionId && job.sessionId !== sessionId) {
        continue
      }
      if (onlyCompleted && (job.status === 'queued' || job.status === 'syncing')) {
        continue
      }
      this.memoryJobs.delete(id)
      removedCount += 1
    }

    if (removedCount > 0) {
      await this.persist()
    }
    return removedCount
  }

  private getJobOrThrow(jobId: string): OfflineQueueJob {
    const job = this.memoryJobs.get(jobId)
    if (!job) {
      throw new Error(`Offline queue job not found: ${jobId}`)
    }
    return job
  }

  private async persist(): Promise<void> {
    await this.port.save(Array.from(this.memoryJobs.values()))
  }
}

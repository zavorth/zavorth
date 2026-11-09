import * as crypto from 'node:crypto'
import * as zlib from 'node:zlib'

export interface SessionBundleManifest {
  bundleVersion: string
  sessionId: string
  title: string
  workspaceCwd: string
  model: string
  createdAt: number
  exportedAt: number
  turnCount: number
  messageCount: number
  snapshotCount: number
  payloadChecksum: string
  exportSource: 'zavorth-desktop'
}

export interface SessionBundleMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt: number
  turnIndex?: number
  toolCalls?: Array<Record<string, unknown>>
}

export interface SessionBundleCheckpoint {
  id: string
  sessionId: string
  turnIndex: number
  turnId: string
  createdAt: number
  summary: string
  messageIds: string[]
  filesModified?: string[]
}

export interface SessionBundlePayload {
  manifest: SessionBundleManifest
  messages: SessionBundleMessage[]
  checkpoints: SessionBundleCheckpoint[]
  workspaceState?: {
    workspaceCwd: string
    modifiedFiles: string[]
  }
}

export interface BundlePackInput {
  sessionId: string
  title: string
  workspaceCwd: string
  model: string
  createdAt: number
  turnCount: number
  messageCount: number
  snapshotCount: number
  messages: SessionBundlePayload['messages']
  checkpoints: SessionBundlePayload['checkpoints']
  workspaceState?: SessionBundlePayload['workspaceState']
}

export interface PackedBundleResult {
  compressedBytes: Buffer
  manifest: SessionBundleManifest
  sha256Hash: string
}

export class SessionBundleCompressorService {
  public pack(input: BundlePackInput): PackedBundleResult {
    const rawDataToHash = JSON.stringify({
      messages: input.messages,
      checkpoints: input.checkpoints,
      workspaceState: input.workspaceState ?? { workspaceCwd: input.workspaceCwd, modifiedFiles: [] }
    })

    const hash = crypto.createHash('sha256').update(rawDataToHash, 'utf8').digest('hex')
    const payloadChecksum = `sha256:${hash}`

    const manifest: SessionBundleManifest = {
      bundleVersion: '1.0.0',
      sessionId: input.sessionId,
      title: input.title,
      workspaceCwd: input.workspaceCwd,
      model: input.model,
      createdAt: input.createdAt,
      exportedAt: Date.now(),
      turnCount: input.turnCount,
      messageCount: input.messageCount,
      snapshotCount: input.snapshotCount,
      payloadChecksum,
      exportSource: 'zavorth-desktop'
    }

    const payload: SessionBundlePayload = {
      manifest,
      messages: input.messages,
      checkpoints: input.checkpoints,
      workspaceState: input.workspaceState
    }

    const jsonString = JSON.stringify(payload)
    const compressedBytes = zlib.gzipSync(Buffer.from(jsonString, 'utf8'))

    return {
      compressedBytes,
      manifest,
      sha256Hash: hash
    }
  }

  public unpack(compressedBytes: Buffer): SessionBundlePayload {
    const decompressed = zlib.gunzipSync(compressedBytes).toString('utf8')
    const payload = JSON.parse(decompressed) as SessionBundlePayload

    if (!payload.manifest || !payload.messages) {
      throw new Error('Invalid .zsession bundle: missing required manifest or messages payload')
    }

    const rawDataToHash = JSON.stringify({
      messages: payload.messages,
      checkpoints: payload.checkpoints ?? [],
      workspaceState: payload.workspaceState ?? {
        workspaceCwd: payload.manifest.workspaceCwd,
        modifiedFiles: []
      }
    })

    const computedHash = crypto.createHash('sha256').update(rawDataToHash, 'utf8').digest('hex')
    const expectedHash = payload.manifest.payloadChecksum.replace(/^sha256:/, '')

    if (computedHash !== expectedHash) {
      throw new Error(
        `Integrity validation failed for .zsession bundle. Expected ${expectedHash}, computed ${computedHash}`
      )
    }

    return payload
  }
}

export type OfflineQueueJobStatus = 'queued' | 'syncing' | 'delivered' | 'failed'

export interface OfflineQueueJob {
  id: string
  sessionId: string
  turnIndex: number
  prompt: string
  status: OfflineQueueJobStatus
  retryCount: number
  maxRetries: number
  createdAt: number
  updatedAt: number
  lastAttemptAt?: number
  lastError?: string
}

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

    const existingSessionJobs = this.listJobs(params.sessionId)
    const turnIndex = params.turnIndex ?? existingSessionJobs.length

    const job: OfflineQueueJob = {
      id,
      sessionId: params.sessionId,
      turnIndex,
      prompt: params.prompt.trim(),
      status: 'queued',
      retryCount: 0,
      maxRetries: 5,
      createdAt: now,
      updatedAt: now
    }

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
      updatedAt: Date.now(),
      lastAttemptAt: Date.now()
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
      throw new Error(`Offline job not found in queue: ${jobId}`)
    }
    return job
  }

  private async persist(): Promise<void> {
    const all = Array.from(this.memoryJobs.values())
    await this.port.save(all)
  }
}

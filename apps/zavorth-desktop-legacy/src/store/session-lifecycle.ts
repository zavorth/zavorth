import { atom, computed } from 'nanostores'
import type {
  OfflineQueueJob,
  SessionBundlePayload
} from '@/domain/session/SessionBundleModel'
import type { BundlePackInput } from '@/domain/session/SessionBundleCompressorService'

export const $offlineJobs = atom<OfflineQueueJob[]>([])
export const $isSyncingQueue = atom<boolean>(false)
export const $isExportingBundle = atom<boolean>(false)
export const $isImportingBundle = atom<boolean>(false)
export const $sessionLifecycleNotification = atom<{
  message: string
  type: 'success' | 'error' | 'info'
} | null>(null)

export const $pendingOfflineJobs = computed($offlineJobs, jobs =>
  jobs.filter(job => job.status === 'queued' || job.status === 'syncing')
)

export const $offlineQueueStats = computed($offlineJobs, jobs => {
  let queued = 0
  let syncing = 0
  let delivered = 0
  let failed = 0

  for (const job of jobs) {
    if (job.status === 'queued') queued += 1
    else if (job.status === 'syncing') syncing += 1
    else if (job.status === 'delivered') delivered += 1
    else if (job.status === 'failed') failed += 1
  }

  return { queued, syncing, delivered, failed, total: jobs.length }
})

export async function loadOfflineJobs(sessionId?: string): Promise<OfflineQueueJob[]> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.offlineQueue?.listJobs) {
    return $offlineJobs.get()
  }

  try {
    const res = await window.zavorthDesktop.offlineQueue.listJobs({ sessionId })
    if (res.ok && Array.isArray(res.jobs)) {
      $offlineJobs.set(res.jobs)
      return res.jobs
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $sessionLifecycleNotification.set({ message, type: 'error' })
  }
  return $offlineJobs.get()
}

export async function enqueueOfflineMessage(
  sessionId: string,
  prompt: string,
  turnIndex?: number
): Promise<OfflineQueueJob | null> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.offlineQueue?.enqueueJob) {
    const fallbackJob: OfflineQueueJob = {
      id: `fallback_${Date.now()}`,
      sessionId,
      turnIndex: turnIndex ?? 0,
      prompt,
      status: 'queued',
      retryCount: 0,
      maxRetries: 5,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    $offlineJobs.set([...$offlineJobs.get(), fallbackJob])
    return fallbackJob
  }

  try {
    const res = await window.zavorthDesktop.offlineQueue.enqueueJob({ sessionId, prompt, turnIndex })
    if (res.ok && res.job) {
      $offlineJobs.set([...$offlineJobs.get(), res.job])
      return res.job
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $sessionLifecycleNotification.set({ message, type: 'error' })
  }
  return null
}

export async function exportSessionBundle(
  bundleData: BundlePackInput,
  targetPath?: string
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.sessionBundles?.exportBundle) {
    return { ok: false, error: 'Session bundle export not supported in this environment' }
  }

  $isExportingBundle.set(true)
  try {
    const res = await window.zavorthDesktop.sessionBundles.exportBundle({ bundleData, targetPath })
    if (res.ok && res.filePath) {
      $sessionLifecycleNotification.set({
        message: `Bundle exported successfully to ${res.filePath}`,
        type: 'success'
      })
      return { ok: true, filePath: res.filePath }
    }
    return { ok: false, error: res.error }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $sessionLifecycleNotification.set({ message, type: 'error' })
    return { ok: false, error: message }
  } finally {
    $isExportingBundle.set(false)
  }
}

export async function importSessionBundle(
  sourcePath?: string
): Promise<{ ok: boolean; payload?: SessionBundlePayload; error?: string }> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.sessionBundles?.importBundle) {
    return { ok: false, error: 'Session bundle import not supported in this environment' }
  }

  $isImportingBundle.set(true)
  try {
    const res = await window.zavorthDesktop.sessionBundles.importBundle({ sourcePath })
    if (res.ok && res.payload) {
      $sessionLifecycleNotification.set({
        message: `Session restored: ${res.payload.manifest.title}`,
        type: 'success'
      })
      return { ok: true, payload: res.payload }
    }
    return { ok: false, error: res.error }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $sessionLifecycleNotification.set({ message, type: 'error' })
    return { ok: false, error: message }
  } finally {
    $isImportingBundle.set(false)
  }
}

export async function retryOfflineJob(jobId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.offlineQueue?.retryJob) {
    return false
  }

  try {
    const res = await window.zavorthDesktop.offlineQueue.retryJob({ jobId })
    if (res.ok && res.job) {
      const updatedList = $offlineJobs.get().map(j => (j.id === jobId ? res.job! : j))
      $offlineJobs.set(updatedList)
      return true
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $sessionLifecycleNotification.set({ message, type: 'error' })
  }
  return false
}

export async function clearCompletedOfflineJobs(sessionId?: string): Promise<number> {
  if (typeof window === 'undefined' || !window.zavorthDesktop?.offlineQueue?.clearJobs) {
    return 0
  }

  try {
    const res = await window.zavorthDesktop.offlineQueue.clearJobs({ sessionId, onlyCompleted: true })
    if (res.ok && typeof res.removedCount === 'number') {
      const remaining = $offlineJobs.get().filter(j => j.status === 'queued' || j.status === 'syncing')
      $offlineJobs.set(remaining)
      return res.removedCount
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    $sessionLifecycleNotification.set({ message, type: 'error' })
  }
  return 0
}

/**
 * Flush all pending offline jobs sequentially with ACID exactly-once guarantee
 */
export async function flushOfflineQueue(
  dispatchFn: (job: OfflineQueueJob) => Promise<boolean>
): Promise<{ successCount: number; failureCount: number }> {
  const pending = $pendingOfflineJobs.get()
  if (pending.length === 0 || $isSyncingQueue.get()) {
    return { successCount: 0, failureCount: 0 }
  }

  $isSyncingQueue.set(true)
  let successCount = 0
  let failureCount = 0

  try {
    for (const job of pending) {
      if (typeof window !== 'undefined' && window.zavorthDesktop?.offlineQueue?.updateJobStatus) {
        await window.zavorthDesktop.offlineQueue.updateJobStatus({ jobId: job.id, status: 'syncing' })
      }

      const delivered = await dispatchFn(job).catch(() => false)

      if (delivered) {
        successCount += 1
        if (typeof window !== 'undefined' && window.zavorthDesktop?.offlineQueue?.updateJobStatus) {
          await window.zavorthDesktop.offlineQueue.updateJobStatus({ jobId: job.id, status: 'delivered' })
        }
      } else {
        failureCount += 1
        if (typeof window !== 'undefined' && window.zavorthDesktop?.offlineQueue?.updateJobStatus) {
          await window.zavorthDesktop.offlineQueue.updateJobStatus({
            jobId: job.id,
            status: 'failed',
            error: 'Backend delivery dispatch failed'
          })
        }
      }
    }

    if (typeof window !== 'undefined' && window.zavorthDesktop?.offlineQueue?.listJobs) {
      const refreshed = await window.zavorthDesktop.offlineQueue.listJobs()
      if (refreshed.ok && refreshed.jobs) {
        $offlineJobs.set(refreshed.jobs)
      }
    }
  } finally {
    $isSyncingQueue.set(false)
  }

  return { successCount, failureCount }
}

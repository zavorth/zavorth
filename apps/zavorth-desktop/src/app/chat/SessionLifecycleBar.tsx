import { useStore } from '@nanostores/react'
import type { FC } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import {
  $isExportingBundle,
  $isImportingBundle,
  $isSyncingQueue,
  $pendingOfflineJobs,
  $sessionLifecycleNotification,
  clearCompletedOfflineJobs,
  exportSessionBundle,
  flushOfflineQueue,
  importSessionBundle
} from '@/store/session-lifecycle'
import type { BundlePackInput } from '@/domain/session/SessionBundleCompressorService'

export interface SessionLifecycleBarProps {
  currentSessionId?: string
  currentTitle?: string
  currentModel?: string
  workspaceCwd?: string
  messages?: unknown[]
  checkpoints?: unknown[]
  onSessionRestored?: (sessionId: string) => void
}

export const SessionLifecycleBar: FC<SessionLifecycleBarProps> = ({
  currentSessionId,
  currentTitle = 'Untitled Session',
  currentModel = 'default',
  workspaceCwd = '',
  messages = [],
  checkpoints = [],
  onSessionRestored
}) => {
  const { t } = useI18n()
  const pendingJobs = useStore($pendingOfflineJobs)
  const isSyncing = useStore($isSyncingQueue)
  const isExporting = useStore($isExportingBundle)
  const isImporting = useStore($isImportingBundle)
  const notification = useStore($sessionLifecycleNotification)

  const handleExport = async () => {
    if (!currentSessionId) return

    const packInput: BundlePackInput = {
      sessionId: currentSessionId,
      title: currentTitle,
      workspaceCwd,
      model: currentModel,
      createdAt: Date.now(),
      turnCount: checkpoints.length,
      messageCount: messages.length,
      snapshotCount: checkpoints.length,
      messages: (messages as any[]).map((m, idx) => ({
        id: m.id ?? `m_${idx}`,
        role: m.role ?? 'user',
        content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''),
        createdAt: m.createdAt ?? Date.now(),
        turnIndex: m.turnIndex ?? idx
      })),
      checkpoints: (checkpoints as any[]).map((c, idx) => ({
        id: c.id ?? `cp_${idx}`,
        sessionId: currentSessionId,
        turnIndex: c.turnIndex ?? idx,
        turnId: c.turnId ?? `turn_${idx}`,
        createdAt: c.createdAt ?? Date.now(),
        summary: c.summary ?? `Turn ${idx}`,
        messageIds: Array.isArray(c.messageIds) ? c.messageIds : []
      })),
      workspaceState: {
        workspaceCwd,
        modifiedFiles: []
      }
    }

    await exportSessionBundle(packInput)
  }

  const handleImport = async () => {
    const res = await importSessionBundle()
    if (res.ok && res.payload) {
      onSessionRestored?.(res.payload.manifest.sessionId)
    }
  }

  const handleSyncQueue = async () => {
    await flushOfflineQueue(async (job) => {
      if (typeof window !== 'undefined' && window.zavorthDesktop?.api) {
        try {
          await window.zavorthDesktop.api({
            path: `/api/sessions/${job.sessionId}/prompt`,
            method: 'POST',
            body: { prompt: job.prompt }
          })
          return true
        } catch {
          return false
        }
      }
      return false
    })
  }

  return (
    <div className="flex flex-col border-b border-border/40 bg-muted/20 px-4 py-2 text-xs">
      <div className="flex items-center justify-between gap-3">
        {/* Offline Queue Indicator */}
        <div className="flex items-center gap-2">
          {pendingJobs.length > 0 ? (
            <div className="flex items-center gap-2 rounded bg-amber-500/10 px-2 py-1 text-amber-500">
              <Codicon name="cloud-upload" size="0.875rem" />
              <span>
                {t.sessions?.offlineQueuePending
                  ? t.sessions.offlineQueuePending(pendingJobs.length)
                  : `${pendingJobs.length} offline message(s) queued`}
              </span>
              <button
                type="button"
                onClick={handleSyncQueue}
                disabled={isSyncing}
                className="ml-1 inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-medium hover:bg-amber-500/30 disabled:opacity-50"
              >
                <Codicon name="sync" size="0.75rem" className={isSyncing ? 'animate-spin' : ''} />
                <span>
                  {isSyncing
                    ? t.sessions?.offlineQueueSyncing ?? 'Syncing…'
                    : 'Sync Now'}
                </span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-muted-foreground/70">
              <Codicon name="check" size="0.75rem" />
              <span>{t.sessions?.offlineQueueSynced ?? 'Queue synced'}</span>
            </div>
          )}
        </div>

        {/* Bundle Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={!currentSessionId || isExporting}
            title={t.sessions?.exportBundle ?? 'Export .zsession Bundle'}
            className="inline-flex items-center gap-1.5 rounded border border-border/60 bg-background/50 px-2.5 py-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <Codicon name="archive" size="0.875rem" />
            <span>
              {isExporting
                ? t.sessions?.exporting ?? 'Exporting…'
                : t.sessions?.exportBundle ?? 'Export .zsession'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleImport}
            disabled={isImporting}
            title={t.sessions?.importBundle ?? 'Import .zsession Bundle'}
            className="inline-flex items-center gap-1.5 rounded border border-border/60 bg-background/50 px-2.5 py-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
          >
            <Codicon name="cloud-download" size="0.875rem" />
            <span>
              {isImporting
                ? t.sessions?.importing ?? 'Importing…'
                : t.sessions?.importBundle ?? 'Import .zsession'}
            </span>
          </button>
        </div>
      </div>

      {/* Notification Toast Banner */}
      {notification && (
        <div
          className={`mt-2 flex items-center justify-between rounded px-2.5 py-1 ${
            notification.type === 'error'
              ? 'bg-destructive/15 text-destructive'
              : notification.type === 'success'
              ? 'bg-emerald-500/15 text-emerald-500'
              : 'bg-muted text-muted-foreground'
          }`}
        >
          <div className="flex items-center gap-2">
            <Codicon
              name={notification.type === 'error' ? 'warning' : 'check'}
              size="0.75rem"
            />
            <span>{notification.message}</span>
          </div>
          <button
            type="button"
            onClick={() => $sessionLifecycleNotification.set(null)}
            className="hover:opacity-75"
          >
            <Codicon name="close" size="0.75rem" />
          </button>
        </div>
      )}
    </div>
  )
}

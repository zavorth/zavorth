import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState } from 'react'

import { useSessionView } from '@/app/chat/session-view'
import { useI18n } from '@/i18n'
import { Download, MonitorPlay } from '@/lib/icons'
import { normalizeOrLocalPreviewTarget } from '@/lib/local-preview'
import { downloadGatewayMediaFile } from '@/lib/media'
import { previewName } from '@/lib/preview-targets'
import { notifyError } from '@/store/notifications'
import { $previewTabSources, closePreviewForSource, openPreview, type PreviewRecordSource } from '@/store/preview'

export interface PreviewAttachmentProps {
  source?: PreviewRecordSource
  target: string
}

export function PreviewAttachment({ source = 'manual', target }: PreviewAttachmentProps) {
  const { t } = useI18n()
  const currentCwd = useStore(useSessionView().$cwd)
  const openSources = useStore($previewTabSources)
  const [opening, setOpening] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [downloaded, setDownloaded] = useState(false)

  const cwdRef = useRef(currentCwd)
  const isMountedRef = useRef(false)
  const requestTokenRef = useRef(0)
  const targetRef = useRef(target)

  const displayName = previewName(target)
  const isCurrentlyActive = openSources.includes(target)

  cwdRef.current = currentCwd
  targetRef.current = target

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      requestTokenRef.current += 1
    }
  }, [])

  useEffect(() => {
    requestTokenRef.current += 1
    setOpening(false)
  }, [currentCwd, target])

  async function handleTogglePreview() {
    if (opening) {
      return
    }

    if (isCurrentlyActive) {
      closePreviewForSource(target)
      return
    }

    const token = ++requestTokenRef.current
    const requestedTarget = target
    const requestedCwd = currentCwd

    setOpening(true)

    try {
      const preview = await normalizeOrLocalPreviewTarget(requestedTarget, requestedCwd || undefined)

      if (
        !isMountedRef.current ||
        requestTokenRef.current !== token ||
        targetRef.current !== requestedTarget ||
        cwdRef.current !== requestedCwd
      ) {
        return
      }

      if (!preview) {
        throw new Error(`Could not open preview target: ${requestedTarget}`)
      }

      openPreview(preview, source)
    } catch (error) {
      if (
        !isMountedRef.current ||
        requestTokenRef.current !== token ||
        targetRef.current !== requestedTarget ||
        cwdRef.current !== requestedCwd
      ) {
        return
      }

      notifyError(error, t.preview.unavailable)
    } finally {
      if (isMountedRef.current && requestTokenRef.current === token) {
        setOpening(false)
      }
    }
  }

  async function handleDownloadFile() {
    if (downloading) {
      return
    }

    setDownloading(true)

    try {
      const result = await downloadGatewayMediaFile(target)
      if (isMountedRef.current && result.saved) {
        setDownloaded(true)
        setTimeout(() => {
          if (isMountedRef.current) {
            setDownloaded(false)
          }
        }, 2000)
      }
    } catch (error) {
      if (isMountedRef.current) {
        notifyError(error, t.fileMenu.downloadFailed)
      }
    } finally {
      if (isMountedRef.current) {
        setDownloading(false)
      }
    }
  }

  return (
    <div className="flex w-full max-w-160 items-center gap-2 rounded-lg border border-(--ui-stroke-tertiary) bg-card/55 px-2.5 py-1.5 text-sm">
      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted/55 text-muted-foreground/85">
        <MonitorPlay className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-[0.78rem] font-medium text-foreground/90" title={target}>
        {displayName}
      </span>
      <button
        aria-label={t.fileMenu.download}
        className="flex shrink-0 items-center gap-1 rounded-md border border-(--ui-stroke-tertiary) bg-background/40 px-2 py-1 text-[0.7rem] font-medium text-muted-foreground transition-colors hover:bg-accent/55 hover:text-foreground disabled:opacity-50"
        disabled={downloading}
        onClick={() => void handleDownloadFile()}
        title={t.fileMenu.download}
        type="button"
      >
        <Download className="size-3" />
        {downloaded ? t.fileMenu.downloadSaved : t.fileMenu.download}
      </button>
      <button
        className="shrink-0 rounded-md border border-(--ui-stroke-tertiary) bg-background/40 px-2 py-1 text-[0.7rem] font-medium text-muted-foreground transition-colors hover:bg-accent/55 hover:text-foreground disabled:opacity-50"
        disabled={opening}
        onClick={() => void handleTogglePreview()}
        type="button"
      >
        {opening ? t.preview.opening : isCurrentlyActive ? t.preview.hide : t.preview.openPreview}
      </button>
    </div>
  )
}

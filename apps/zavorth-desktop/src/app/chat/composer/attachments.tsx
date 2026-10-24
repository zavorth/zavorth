import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { useSessionView } from '@/app/chat/session-view'
import { ImageLightbox } from '@/components/chat/zoomable-image'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { useImageDownload } from '@/hooks/use-image-download'
import { useI18n } from '@/i18n'
import { readDesktopFileDataUrlLocalFirst } from '@/lib/desktop-fs'
import { AlertCircle, FileText, FolderOpen, ImageIcon, Link, Loader2, MessageCode, Terminal } from '@/lib/icons'
import { normalizeOrLocalPreviewTarget } from '@/lib/local-preview'
import { cn } from '@/lib/utils'
import type { ComposerAttachment } from '@/store/composer'
import { notifyError } from '@/store/notifications'
import { openPreview } from '@/store/preview'

export function AttachmentList({
  attachments,
  onRemove
}: {
  attachments: ComposerAttachment[]
  onRemove?: (id: string) => void
}) {
  return (
    <div className="flex max-w-full flex-wrap gap-1.5 px-1 pt-1" data-slot="composer-attachments">
      {attachments.filter(Boolean).map(attachment => (
        <AttachmentPill
          attachment={attachment}
          key={attachment.occurrenceId ? `occ:${attachment.occurrenceId}` : attachment.id}
          onRemove={onRemove}
        />
      ))}
    </div>
  )
}

function AttachmentPill({
  attachment,
  onRemove
}: {
  attachment: ComposerAttachment
  onRemove?: (id: string) => void
}) {
  const { t } = useI18n()
  const composerLocale = t.composer

  const AttachmentIcon = {
    file: FileText,
    folder: FolderOpen,
    image: ImageIcon,
    review: MessageCode,
    terminal: Terminal,
    url: Link
  }[attachment.kind]

  const activeCwd = useStore(useSessionView().$cwd)
  const isUploadInProgress = attachment.uploadState === 'uploading'
  const hasUploadFailure = attachment.uploadState === 'error'

  const canBePreviewed =
    attachment.kind !== 'folder' &&
    attachment.kind !== 'terminal' &&
    attachment.kind !== 'review' &&
    !isUploadInProgress

  const secondaryDetailText =
    attachment.kind !== 'review' && attachment.detail && attachment.detail !== attachment.label
      ? attachment.detail
      : undefined

  const [activeImageDataUrl, setActiveImageDataUrl] = useState<string>()
  const resolvedLightboxSource =
    attachment.kind === 'image' && !isUploadInProgress
      ? attachment.previewUrl || activeImageDataUrl
      : undefined
  const [isLightboxOpen, setIsLightboxOpen] = useState(false)
  const { download, saving } = useImageDownload(resolvedLightboxSource)

  async function handleOpenAttachment() {
    if (!canBePreviewed) {
      return
    }

    if (attachment.kind === 'image') {
      try {
        let imageSource = resolvedLightboxSource || ''

        if (!imageSource) {
          const candidatePaths = [attachment.path, attachment.detail].filter(
            (candidatePath, idx, list): candidatePath is string =>
              Boolean(candidatePath) && list.indexOf(candidatePath) === idx
          )

          let recordedError: unknown

          for (const targetPath of candidatePaths) {
            try {
              imageSource = await readDesktopFileDataUrlLocalFirst(targetPath)
              if (imageSource) {
                break
              }
            } catch (err) {
              recordedError = err
            }
          }

          if (!imageSource && recordedError) {
            throw recordedError
          }
        }

        if (!imageSource) {
          throw new Error(composerLocale.couldNotPreview(attachment.label))
        }

        setActiveImageDataUrl(imageSource)
        setIsLightboxOpen(true)
      } catch (err) {
        notifyError(err, composerLocale.previewUnavailable)
      }
      return
    }

    const uncleanedTarget =
      attachment.path ||
      attachment.detail ||
      attachment.refText?.replace(/^@(file|image|url):/, '') ||
      attachment.label ||
      ''

    const normalizedTarget = uncleanedTarget.replace(/^`|`$/g, '')
    if (!normalizedTarget) {
      return
    }

    try {
      const targetPreview = await normalizeOrLocalPreviewTarget(normalizedTarget, activeCwd || undefined)
      if (!targetPreview) {
        throw new Error(composerLocale.couldNotPreview(attachment.label))
      }

      openPreview(targetPreview, 'manual')
    } catch (err) {
      notifyError(err, composerLocale.previewUnavailable)
    }
  }

  return (
    <>
      <Tip label={attachment.path || attachment.detail || attachment.label}>
        <div className="group/attachment relative min-w-0 shrink-0">
          <button
            aria-busy={isUploadInProgress || undefined}
            aria-label={canBePreviewed ? composerLocale.previewLabel(attachment.label) : attachment.label}
            className={cn(
              'flex max-w-56 items-center gap-2 rounded-2xl border bg-background/50 px-2 py-1.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-colors disabled:cursor-default',
              hasUploadFailure
                ? 'border-destructive/45 hover:border-destructive/60'
                : 'border-border/60 hover:border-primary/35 hover:bg-accent/45'
            )}
            disabled={!canBePreviewed}
            onClick={() => void handleOpenAttachment()}
            type="button"
          >
            <span className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg border border-border/55 bg-muted/35 text-muted-foreground">
              {(attachment.thumbnailUrl || attachment.previewUrl) && attachment.kind === 'image' ? (
                <img
                  alt={attachment.label}
                  className="size-full object-cover"
                  draggable={false}
                  src={attachment.thumbnailUrl ?? attachment.previewUrl}
                />
              ) : (
                <AttachmentIcon className="size-3.5" />
              )}
              {isUploadInProgress && (
                <span className="absolute inset-0 grid place-items-center bg-background/60 backdrop-blur-[1px]">
                  <Loader2 className="size-3.5 animate-spin text-foreground/75" />
                </span>
              )}
              {hasUploadFailure && (
                <span className="absolute inset-0 grid place-items-center bg-destructive/15">
                  <AlertCircle className="size-3.5 text-destructive" />
                </span>
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[0.72rem] font-medium leading-4 text-foreground/90">
                {attachment.label}
              </span>
              {secondaryDetailText && (
                <span
                  className={cn(
                    'block truncate text-[0.62rem] leading-3.5',
                    hasUploadFailure ? 'text-destructive/80' : 'text-muted-foreground/65'
                  )}
                >
                  {secondaryDetailText}
                </span>
              )}
            </span>
          </button>
          {onRemove && (
            <button
              aria-label={composerLocale.removeAttachment(attachment.label)}
              className="absolute -right-1 -top-1 grid size-3.5 place-items-center rounded-full border border-border/70 bg-background text-muted-foreground opacity-0 shadow-xs transition hover:bg-accent hover:text-foreground group-hover/attachment:opacity-100 focus-visible:opacity-100"
              onClick={() => onRemove(attachment.id)}
              type="button"
            >
              <Codicon name="close" size="0.625rem" />
            </button>
          )}
        </div>
      </Tip>
      {resolvedLightboxSource && (
        <ImageLightbox
          alt={attachment.label}
          copy={t.desktop}
          onClick={download}
          onOpenChange={open => {
            setIsLightboxOpen(open)
            if (!open && !attachment.previewUrl) {
              setActiveImageDataUrl(undefined)
            }
          }}
          open={isLightboxOpen}
          saving={saving}
          src={resolvedLightboxSource}
        />
      )}
    </>
  )
}

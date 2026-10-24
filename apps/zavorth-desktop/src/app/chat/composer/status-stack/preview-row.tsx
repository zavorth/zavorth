import { useStore } from '@nanostores/react'
import { memo, useState } from 'react'

import { StatusRow } from '@/components/chat/status-row'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { isDesktopFsRemoteMode } from '@/lib/desktop-fs'
import { normalizeOrLocalPreviewTarget, openPreviewTargetInBrowser } from '@/lib/local-preview'
import { cn } from '@/lib/utils'
import { notifyError } from '@/store/notifications'
import { $previewTabSources, closePreviewForSource, openPreview } from '@/store/preview'
import { type PreviewArtifact } from '@/store/preview-status'

interface PreviewStatusRowProps {
  item: PreviewArtifact
  onDismiss: (id: string) => void
}

export const PreviewStatusRow = memo(function PreviewStatusRow({ item, onDismiss }: PreviewStatusRowProps) {
  const { t } = useI18n()
  const activeOpenSources = useStore($previewTabSources)
  const [isOpeningTarget, setIsOpeningTarget] = useState(false)
  const isTargetOpenInTree = activeOpenSources.includes(item.target)

  const resolveTargetEntity = async () => {
    const resolvedTarget = await normalizeOrLocalPreviewTarget(item.target, item.cwd || undefined)
    if (!resolvedTarget) {
      throw new Error(`Could not open preview target: ${item.target}`)
    }
    return resolvedTarget
  }

  const toggleTargetPreview = async () => {
    if (isOpeningTarget) {
      return
    }

    if (isTargetOpenInTree) {
      closePreviewForSource(item.target)
      return
    }

    setIsOpeningTarget(true)

    try {
      openPreview(await resolveTargetEntity(), 'tool-result')
    } catch (err) {
      notifyError(err, t.preview.unavailable)
    } finally {
      setIsOpeningTarget(false)
    }
  }

  const handleDefaultOpen = async () => {
    try {
      const resolvedTarget = await resolveTargetEntity()

      if (resolvedTarget.kind === 'file' && resolvedTarget.previewKind !== 'html' && isDesktopFsRemoteMode()) {
        openPreview(resolvedTarget, 'tool-result')
        return
      }

      await openPreviewTargetInBrowser(resolvedTarget)
    } catch (err) {
      notifyError(err, t.preview.unavailable)
    }
  }

  return (
    <StatusRow
      dismiss={{ label: t.statusStack.dismiss, onDismiss: () => onDismiss(item.id) }}
      leading={
        <Codicon
          aria-hidden
          className={cn('text-muted-foreground/70', isOpeningTarget && 'animate-pulse')}
          name="globe"
          size="0.8rem"
        />
      }
      onActivate={event => {
        if (event.metaKey || event.ctrlKey) {
          void toggleTargetPreview()
        } else {
          void handleDefaultOpen()
        }
      }}
    >
      <Tip
        label={
          <>
            {item.target}
            <br />
            <span className="opacity-70">{t.preview.linkHint}</span>
          </>
        }
        placement="row"
      >
        <span className="min-w-0 truncate text-[0.73rem] leading-4 text-foreground/92">{item.label}</span>
      </Tip>
    </StatusRow>
  )
})

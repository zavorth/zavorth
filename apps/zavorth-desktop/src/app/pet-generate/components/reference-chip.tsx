import { useState } from 'react'

import { ImageLightbox } from '@/components/chat/zoomable-image'
import { useImageDownload } from '@/hooks/use-image-download'
import { useI18n } from '@/i18n'
import { X } from '@/lib/icons'

export interface ReferenceChipProps {
  readonly name: string
  readonly onRemove: () => void
  readonly src: string
}

export function ReferenceChip({ name, onRemove, src }: ReferenceChipProps) {
  const { t } = useI18n()
  const { download, saving } = useImageDownload(src)
  const [isViewerOpen, setIsViewerOpen] = useState(false)

  return (
    <div className="ml-auto flex h-6 items-center gap-2 self-start rounded-lg border border-border/60 bg-background/50 pl-1 pr-2">
      <button
        className="shrink-0"
        onClick={() => setIsViewerOpen(true)}
        title={t.desktop.openImage}
        type="button"
      >
        <img alt={name} className="size-4 rounded-md object-cover" src={src} />
      </button>

      <span className="max-w-40 truncate text-[0.64rem] font-medium text-foreground/50">
        {name || 'Reference'}
      </span>
      <button
        aria-label="Remove reference"
        className="text-(--ui-text-tertiary) transition not-hover:opacity-50"
        onClick={onRemove}
        type="button"
      >
        <X className="size-3" />
      </button>

      <ImageLightbox
        alt={name}
        copy={t.desktop}
        onClick={download}
        onOpenChange={setIsViewerOpen}
        open={isViewerOpen}
        saving={saving}
        src={src}
      />
    </div>
  )
}

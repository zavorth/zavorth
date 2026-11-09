'use client'

import { useEffect, useState } from 'react'

import { WIDGET_SHELL_CLASS } from '@/components/chat/widget-shell'
import { ImageLightbox } from '@/components/chat/zoomable-image'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { useImageDownload } from '@/hooks/use-image-download'
import { useI18n } from '@/i18n'
import { ExternalLink } from '@/lib/external-link'
import { type Listing, parseListings, specLine } from '@/lib/listing-embed'
import { cn } from '@/lib/utils'

import type { RichFenceProps } from './types'

const CONVERSATION_TEXT_SIZE_CLASS = 'text-[length:var(--conversation-text-font-size)]'
const CONVERSATION_META_SIZE_CLASS = 'text-[length:var(--conversation-tool-font-size)]'

export default function ListingEmbed({ code, streaming }: RichFenceProps) {
  const parsedListingCollection = streaming ? [] : parseListings(code)

  if (parsedListingCollection.length === 0) {
    throw new Error('listing: no renderable listings')
  }

  return (
    <span className="my-(--paragraph-gap) flex w-full max-w-128 flex-col gap-3" data-slot="aui_listing-set">
      {parsedListingCollection.map(listing => (
        <ListingCard key={listing.id} listing={listing} />
      ))}
    </span>
  )
}

function ListingCard({ listing }: { listing: Listing }) {
  const technicalSpecsLine = specLine(listing)
  const metaInformationLine = [technicalSpecsLine, ...listing.facts].filter(Boolean).join(' · ')

  return (
    <span
      className={cn(
        WIDGET_SHELL_CLASS,
        'not-prose block overflow-hidden p-0',
        'rounded-2xl border border-white/10 bg-background/80 backdrop-blur-xl shadow-lg transition-all hover:border-white/20'
      )}
      data-slot="aui_listing-card"
    >
      {listing.images.length > 0 && <ListingGallery address={listing.address} images={listing.images} />}

      <span className="block px-4 py-3.5">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className={cn(CONVERSATION_TEXT_SIZE_CLASS, 'font-medium text-foreground')}>
            {listing.address}
          </span>
          {listing.price && (
            <span className={cn(CONVERSATION_TEXT_SIZE_CLASS, 'font-medium tabular-nums text-foreground')}>
              {listing.price}
            </span>
          )}
        </span>

        {metaInformationLine && (
          <span className={cn(CONVERSATION_META_SIZE_CLASS, 'mt-1 block tabular-nums text-muted-foreground')}>
            {metaInformationLine}
          </span>
        )}

        {listing.note && (
          <span className={cn(CONVERSATION_TEXT_SIZE_CLASS, 'mt-2 block leading-relaxed text-foreground/80')}>
            {listing.note}
          </span>
        )}

        {listing.catches.length > 0 && (
          <span className={cn(CONVERSATION_META_SIZE_CLASS, 'mt-2.5 flex items-center gap-1.5 text-muted-foreground')}>
            <Codicon className="shrink-0 text-amber-500" name="warning" size="0.75rem" />
            <span className="min-w-0">{listing.catches.join(' · ')}</span>
          </span>
        )}

        {listing.links.length > 0 && (
          <span className={cn(CONVERSATION_META_SIZE_CLASS, 'mt-2.5 flex flex-wrap gap-x-3 gap-y-1')}>
            {listing.links.map(link => (
              <ExternalLink href={link.url} key={link.url}>
                {link.label}
              </ExternalLink>
            ))}
          </span>
        )}
      </span>
    </span>
  )
}

function ListingGallery({ address, images }: { address: string; images: string[] }) {
  const { t } = useI18n()
  const [unreachableImageUrls, setUnreachableImageUrls] = useState<string[]>([])
  const [activeViewerIndex, setActiveViewerIndex] = useState<number | null>(null)

  const verifiedImages = images.filter(url => !unreachableImageUrls.includes(url))
  const focusedPosition = activeViewerIndex === null ? 0 : Math.min(activeViewerIndex, verifiedImages.length - 1)
  const { download, saving } = useImageDownload(verifiedImages[focusedPosition])

  useEffect(() => {
    if (activeViewerIndex === null || verifiedImages.length < 2) {
      return
    }

    const handleKeyboardNavigation = (event: KeyboardEvent) => {
      const stepDelta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0

      if (stepDelta !== 0) {
        event.preventDefault()
        setActiveViewerIndex(current => ((current ?? 0) + stepDelta + verifiedImages.length) % verifiedImages.length)
      }
    }

    window.addEventListener('keydown', handleKeyboardNavigation)
    return () => window.removeEventListener('keydown', handleKeyboardNavigation)
  }, [verifiedImages.length, activeViewerIndex])

  if (verifiedImages.length === 0) {
    return null
  }

  const isMosaicLayout = verifiedImages.length >= 3
  const displayedTiles = verifiedImages.slice(0, isMosaicLayout ? 3 : verifiedImages.length)

  return (
    <>
      <span
        className={cn(
          'grid w-full gap-1 overflow-hidden',
          verifiedImages.length === 1 && 'aspect-[4/3]',
          verifiedImages.length === 2 && 'aspect-[3/2] grid-cols-2',
          isMosaicLayout && 'aspect-[3/2] grid-cols-3 grid-rows-2'
        )}
        data-slot="aui_listing-gallery"
      >
        {displayedTiles.map((imageUrl, tileIndex) => (
          <GalleryTile
            address={address}
            className={cn(isMosaicLayout && tileIndex === 0 && 'col-span-2 row-span-2')}
            key={imageUrl}
            label={t.desktop.openImage}
            more={tileIndex === displayedTiles.length - 1 ? verifiedImages.length - displayedTiles.length : 0}
            onError={() =>
              setUnreachableImageUrls(prev => (prev.includes(imageUrl) ? prev : [...prev, imageUrl]))
            }
            onOpen={() => setActiveViewerIndex(tileIndex)}
            src={imageUrl}
          />
        ))}
      </span>

      <ImageLightbox
        alt={address}
        copy={t.desktop}
        onClick={download}
        onOpenChange={isOpen => setActiveViewerIndex(isOpen ? focusedPosition : null)}
        open={activeViewerIndex !== null}
        saving={saving}
        src={verifiedImages[focusedPosition]}
      />
    </>
  )
}

function GalleryTile({
  address,
  className,
  more,
  onError,
  onOpen,
  src,
  label
}: {
  address: string
  className?: string
  more: number
  onError: () => void
  onOpen: () => void
  src: string
  label: string
}) {
  return (
    <Tip label={label}>
      <button
        className={cn('relative block size-full cursor-zoom-in overflow-hidden bg-muted/60', className)}
        onClick={onOpen}
        type="button"
      >
        <img
          alt={address}
          className="size-full object-cover transition-opacity hover:opacity-90"
          loading="lazy"
          onError={onError}
          referrerPolicy="no-referrer"
          src={src}
        />
        {more > 0 && (
          <span
            className={cn(
              CONVERSATION_TEXT_SIZE_CLASS,
              'absolute inset-0 grid place-items-center bg-background/60 font-medium tabular-nums text-foreground backdrop-blur-sm'
            )}
          >
            +{more}
          </span>
        )}
      </button>
    </Tip>
  )
}

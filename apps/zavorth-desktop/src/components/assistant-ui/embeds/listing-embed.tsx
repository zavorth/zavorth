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

const TEXT_SCALE = 'text-[length:var(--conversation-text-font-size)]'
const META_SCALE = 'text-[length:var(--conversation-tool-font-size)]'

export default function ListingEmbed({ code, streaming }: RichFenceProps) {
  const listings = streaming ? [] : parseListings(code)

  if (listings.length === 0) {
    throw new Error('listing: no renderable listings')
  }

  return (
    <span className="my-(--paragraph-gap) flex w-full max-w-128 flex-col gap-2" data-slot="aui_listing-set">
      {listings.map(listing => (
        <ListingCard key={listing.id} listing={listing} />
      ))}
    </span>
  )
}

function ListingCard({ listing }: { listing: Listing }) {
  const specs = specLine(listing)
  const metaLine = [specs, ...listing.facts].filter(Boolean).join(' · ')

  return (
    <span className={cn(WIDGET_SHELL_CLASS, 'not-prose block overflow-hidden p-0')} data-slot="aui_listing-card">
      {listing.images.length > 0 && <ListingGallery address={listing.address} images={listing.images} />}

      <span className="block px-3.5 py-3">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className={cn(TEXT_SCALE, 'font-medium text-foreground')}>{listing.address}</span>
          {listing.price && (
            <span className={cn(TEXT_SCALE, 'font-medium tabular-nums text-foreground')}>{listing.price}</span>
          )}
        </span>

        {metaLine && <span className={cn(META_SCALE, 'mt-0.5 block tabular-nums text-muted-foreground')}>{metaLine}</span>}

        {listing.note && (
          <span className={cn(TEXT_SCALE, 'mt-1.5 block leading-relaxed text-foreground/80')}>{listing.note}</span>
        )}

        {listing.catches.length > 0 && (
          <span className={cn(META_SCALE, 'mt-2 flex gap-1.5 text-muted-foreground')}>
            <Codicon className="mt-px shrink-0 text-amber-500" name="warning" size="0.75rem" />
            <span className="min-w-0">{listing.catches.join(' · ')}</span>
          </span>
        )}

        {listing.links.length > 0 && (
          <span className={cn(META_SCALE, 'mt-2 flex flex-wrap gap-x-3 gap-y-1')}>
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
  const [brokenImages, setBrokenImages] = useState<string[]>([])
  const [openedIndex, setOpenedIndex] = useState<number | null>(null)

  const validImages = images.filter(src => !brokenImages.includes(src))
  const activePosition = openedIndex === null ? 0 : Math.min(openedIndex, validImages.length - 1)
  const { download, saving } = useImageDownload(validImages[activePosition])

  useEffect(() => {
    if (openedIndex === null || validImages.length < 2) {
      return
    }

    const handleKey = (event: KeyboardEvent) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
      if (step !== 0) {
        event.preventDefault()
        setOpenedIndex(prev => ((prev ?? 0) + step + validImages.length) % validImages.length)
      }
    }

    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [validImages.length, openedIndex])

  if (validImages.length === 0) {
    return null
  }

  const isMosaic = validImages.length >= 3
  const visibleImages = validImages.slice(0, isMosaic ? 3 : validImages.length)

  return (
    <>
      <span
        className={cn(
          'grid w-full gap-1',
          validImages.length === 1 && 'aspect-[4/3]',
          validImages.length === 2 && 'aspect-[3/2] grid-cols-2',
          isMosaic && 'aspect-[3/2] grid-cols-3 grid-rows-2'
        )}
        data-slot="aui_listing-gallery"
      >
        {visibleImages.map((src, tileIndex) => (
          <GalleryTile
            address={address}
            className={cn(isMosaic && tileIndex === 0 && 'col-span-2 row-span-2')}
            key={src}
            label={t.desktop.openImage}
            more={tileIndex === visibleImages.length - 1 ? validImages.length - visibleImages.length : 0}
            onError={() => setBrokenImages(prev => (prev.includes(src) ? prev : [...prev, src]))}
            onOpen={() => setOpenedIndex(tileIndex)}
            src={src}
          />
        ))}
      </span>

      <ImageLightbox
        alt={address}
        copy={t.desktop}
        onClick={download}
        onOpenChange={open => setOpenedIndex(open ? activePosition : null)}
        open={openedIndex !== null}
        saving={saving}
        src={validImages[activePosition]}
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
        className={cn('relative block size-full cursor-zoom-in overflow-hidden bg-muted/55', className)}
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
              TEXT_SCALE,
              'absolute inset-0 grid place-items-center bg-background/55 font-medium tabular-nums text-foreground backdrop-blur-[2px]'
            )}
          >
            +{more}
          </span>
        )}
      </button>
    </Tip>
  )
}

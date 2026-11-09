import { useEffect, useRef, useState } from 'react'

import { PawPrint } from '@/lib/icons'

const DEFAULT_THUMBNAIL_WIDTH = 40
const DEFAULT_THUMBNAIL_HEIGHT = Math.round((DEFAULT_THUMBNAIL_WIDTH * 208) / 192)

export type PetThumbLoader = (slug: string, url?: string) => Promise<string | null>

export interface PetThumbProps {
  slug: string
  url?: string
  alt: string
  load: PetThumbLoader
  size?: number
}

export function PetThumb({
  slug,
  url,
  alt,
  load,
  size = DEFAULT_THUMBNAIL_WIDTH
}: PetThumbProps) {
  const [resolvedSource, setResolvedSource] = useState<string | null>(null)
  const containerRef = useRef<HTMLSpanElement | null>(null)
  const computedHeight = Math.round((size * 208) / 192)

  useEffect(() => {
    const element = containerRef.current
    if (!element || resolvedSource) {
      return
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect()
          void load(slug, url).then(thumbnailUri => {
            if (thumbnailUri) {
              setResolvedSource(thumbnailUri)
            }
          })
        }
      },
      { rootMargin: '120px' }
    )

    observer.observe(element)
    return () => observer.disconnect()
  }, [slug, url, resolvedSource, load])

  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-(--ui-bg-tertiary)/80 text-(--ui-text-tertiary) shadow-sm backdrop-blur-md"
      ref={containerRef}
      style={{ height: computedHeight, width: size }}
    >
      {resolvedSource ? (
        <img
          alt={alt}
          aria-hidden
          className="pointer-events-none size-full object-contain"
          src={resolvedSource}
          style={{ imageRendering: 'pixelated' }}
        />
      ) : (
        <PawPrint className="size-4" />
      )}
    </span>
  )
}

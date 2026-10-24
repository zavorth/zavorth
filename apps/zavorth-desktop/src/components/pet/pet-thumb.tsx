import { useEffect, useRef, useState } from 'react'

import { PawPrint } from '@/lib/icons'

const DEFAULT_THUMB_WIDTH = 40

export type PetThumbLoader = (slug: string, url?: string) => Promise<string | null>

export function PetThumb({
  slug,
  url,
  alt,
  load,
  size = DEFAULT_THUMB_WIDTH
}: {
  slug: string
  url?: string
  alt: string
  load: PetThumbLoader
  size?: number
}) {
  const [dataUri, setDataUri] = useState<string | null>(null)
  const containerRef = useRef<HTMLSpanElement | null>(null)
  const computedHeight = Math.round((size * 208) / 192)

  useEffect(() => {
    const el = containerRef.current

    if (!el || dataUri) {
      return
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect()
          void load(slug, url).then(uri => {
            if (uri) {
              setDataUri(uri)
            }
          })
        }
      },
      { rootMargin: '120px' }
    )

    observer.observe(el)

    return () => observer.disconnect()
  }, [slug, url, dataUri, load])

  return (
    <span
      className="relative inline-flex items-center justify-center overflow-hidden rounded bg-muted/40"
      ref={containerRef}
      style={{ height: computedHeight, width: size }}
    >
      {dataUri ? (
        <img
          alt={alt}
          className="h-full w-full object-contain"
          draggable={false}
          src={dataUri}
          style={{ imageRendering: 'pixelated' }}
        />
      ) : (
        <PawPrint className="size-4 text-muted-foreground/40" />
      )}
    </span>
  )
}

'use client'

import { type CSSProperties } from 'react'

import type { FrameEmbed } from './providers/types'
import { ScrollGate } from './scroll-gate'
import { useIsDark } from './use-is-dark'

const IFRAME_PERMISSIONS = 'autoplay; encrypted-media; picture-in-picture; clipboard-write; fullscreen'

export default function FrameEmbedRenderer({ descriptor }: { descriptor: FrameEmbed }) {
  const isDark = useIsDark()
  const isInteractiveMap = descriptor.provider === 'googlemaps' || descriptor.provider === 'openstreetmap'
  const activeColorScheme = isDark ? 'dark' : 'light'

  const frameStyle: CSSProperties = descriptor.aspectRatio
    ? { aspectRatio: descriptor.aspectRatio, colorScheme: activeColorScheme }
    : { colorScheme: activeColorScheme, height: descriptor.height }

  if (isInteractiveMap) {
    return (
      <div className="relative w-full overflow-hidden" style={frameStyle}>
        <iframe
          allow={IFRAME_PERMISSIONS}
          className="absolute inset-0 size-full border-0 bg-transparent"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          src={descriptor.embedUrl}
          style={{ colorScheme: activeColorScheme }}
          title={`${descriptor.label} embed`}
        />
        <ScrollGate />
      </div>
    )
  }

  return (
    <iframe
      allow={IFRAME_PERMISSIONS}
      allowFullScreen
      className="block w-full border-0 bg-transparent"
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
      scrolling="no"
      src={descriptor.embedUrl}
      style={frameStyle}
      title={`${descriptor.label} embed`}
    />
  )
}

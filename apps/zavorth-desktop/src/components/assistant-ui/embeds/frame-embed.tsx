'use client'

import { type CSSProperties } from 'react'

import type { FrameEmbed } from './providers/types'
import { ScrollGate } from './scroll-gate'
import { useIsDark } from './use-is-dark'

const SANDBOX_PERMISSIONS =
  'autoplay; encrypted-media; picture-in-picture; clipboard-write; fullscreen'

export default function FrameEmbedRenderer({ descriptor }: { descriptor: FrameEmbed }) {
  const isDarkTheme = useIsDark()
  const isMapProvider = descriptor.provider === 'googlemaps' || descriptor.provider === 'openstreetmap'
  const activeColorScheme = isDarkTheme ? 'dark' : 'light'

  const embedStyleDescriptor: CSSProperties = descriptor.aspectRatio
    ? { aspectRatio: descriptor.aspectRatio, colorScheme: activeColorScheme }
    : { colorScheme: activeColorScheme, height: descriptor.height }

  if (isMapProvider) {
    return (
      <div className="relative w-full overflow-hidden rounded-2xl border border-white/10 shadow-lg" style={embedStyleDescriptor}>
        <iframe
          allow={SANDBOX_PERMISSIONS}
          className="absolute inset-0 size-full border-0 bg-transparent"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          src={descriptor.embedUrl}
          style={{ colorScheme: activeColorScheme }}
          title={`${descriptor.label} preview`}
        />
        <ScrollGate />
      </div>
    )
  }

  return (
    <iframe
      allow={SANDBOX_PERMISSIONS}
      allowFullScreen
      className="block w-full border-0 bg-transparent rounded-2xl overflow-hidden shadow-md"
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
      scrolling="no"
      src={descriptor.embedUrl}
      style={embedStyleDescriptor}
      title={`${descriptor.label} preview`}
    />
  )
}

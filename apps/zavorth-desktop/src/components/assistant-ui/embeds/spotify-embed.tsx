'use client'

import { type CSSProperties, useMemo } from 'react'

import type { FrameEmbed } from './providers/types'
import { useIsDark } from './use-is-dark'

const SPOTIFY_IFRAME_ALLOW = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'

function buildSpotifyUrl(embedUrl: string, isDark: boolean): string {
  const url = new URL(embedUrl)
  url.searchParams.set('utm_source', 'generator')
  if (isDark) {
    url.searchParams.set('theme', '0')
  }
  return url.toString()
}

export default function SpotifyEmbedRenderer({ descriptor }: { descriptor: FrameEmbed }) {
  const isDark = useIsDark()
  const iframeSrc = useMemo(() => buildSpotifyUrl(descriptor.embedUrl, isDark), [descriptor.embedUrl, isDark])

  const iframeStyle: CSSProperties = {
    colorScheme: 'light',
    height: descriptor.height
  }

  return (
    <iframe
      allow={SPOTIFY_IFRAME_ALLOW}
      className="block w-full border-0 bg-transparent"
      loading="lazy"
      src={iframeSrc}
      style={iframeStyle}
      title="Spotify embed"
    />
  )
}

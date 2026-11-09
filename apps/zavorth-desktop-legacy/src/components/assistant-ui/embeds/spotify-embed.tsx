'use client'

import { type CSSProperties, useMemo } from 'react'

import type { FrameEmbed } from './providers/types'
import { useIsDark } from './use-is-dark'

const SPOTIFY_ALLOWED_PERMISSIONS = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'

function buildSpotifyEmbedUrl(embedUrl: string, isDark: boolean): string {
  const target = new URL(embedUrl)
  target.searchParams.set('utm_source', 'generator')

  if (isDark) {
    target.searchParams.set('theme', '0')
  }

  return target.toString()
}

export default function SpotifyEmbedRenderer({ descriptor }: { descriptor: FrameEmbed }) {
  const isDarkTheme = useIsDark()
  const frameSource = useMemo(() => buildSpotifyEmbedUrl(descriptor.embedUrl, isDarkTheme), [descriptor.embedUrl, isDarkTheme])

  const iframeStyles: CSSProperties = {
    colorScheme: 'light',
    height: descriptor.height
  }

  return (
    <iframe
      allow={SPOTIFY_ALLOWED_PERMISSIONS}
      className="block w-full rounded-2xl border-0 bg-transparent shadow-md"
      loading="lazy"
      src={frameSource}
      style={iframeStyles}
      title="Spotify embed"
    />
  )
}

'use client'

import { useStore } from '@nanostores/react'
import { type CSSProperties, lazy, Suspense, useState } from 'react'

import { PrettyLink } from '@/lib/external-link'
import { $embedAllowed, $embedMode } from '@/store/embed-consent'

import { EmbedFacade } from './embed-consent'
import { EMBED_MAX_H } from './embed-size'
import { EmbedFail } from './fail'
import type { EmbedDescriptor } from './providers/types'
import { RichBoundary } from './rich-boundary'

const FrameEmbedRenderer = lazy(() => import('./frame-embed'))
const SocialEmbedRenderer = lazy(() => import('./social-embed'))
const SpotifyEmbedRenderer = lazy(() => import('./spotify-embed'))
const YouTubeEmbedRenderer = lazy(() => import('./youtube-embed'))

function computeIntrinsicHeight(descriptor: EmbedDescriptor): number {
  if (descriptor.aspectRatio) {
    return Math.round((descriptor.maxWidth ?? 640) / descriptor.aspectRatio)
  }
  return descriptor.height ?? 320
}

function LazyEmbedComponent({ descriptor }: { descriptor: EmbedDescriptor }) {
  if (descriptor.renderer === 'tweet' || descriptor.provider === 'instagram') {
    return <SocialEmbedRenderer descriptor={descriptor} />
  }

  if (descriptor.provider === 'youtube') {
    return <YouTubeEmbedRenderer descriptor={descriptor} />
  }

  if (descriptor.provider === 'spotify') {
    return <SpotifyEmbedRenderer descriptor={descriptor} />
  }

  return <FrameEmbedRenderer descriptor={descriptor} />
}

export function UrlEmbed({ descriptor }: { descriptor: EmbedDescriptor }) {
  const mode = useStore($embedMode)
  const allowed = useStore($embedAllowed)
  const [hasLoaded, setHasLoaded] = useState(false)

  if (mode === 'off') {
    return <PrettyLink className="wrap-anywhere" href={descriptor.sourceUrl} />
  }

  const isConsented = mode === 'always' || hasLoaded || allowed.includes(descriptor.provider)
  const aspect = descriptor.aspectRatio

  const embedStyle: CSSProperties = {
    containIntrinsicSize: `auto ${computeIntrinsicHeight(descriptor)}px`,
    contentVisibility: 'auto',
    ...(aspect
      ? { width: `min(${descriptor.maxWidth ?? 640}px, 100%, calc(${EMBED_MAX_H} * ${aspect}))` }
      : { width: descriptor.maxWidth ? `min(${descriptor.maxWidth}px, 100%)` : '100%' })
  }

  return (
    <span className="group/embed my-2 block overflow-hidden rounded-lg" data-slot="aui_embed-card" style={embedStyle}>
      <RichBoundary fallback={<EmbedFail label={descriptor.label} />} resetKey={descriptor.id}>
        {isConsented ? (
          <Suspense fallback={null}>
            <LazyEmbedComponent descriptor={descriptor} />
          </Suspense>
        ) : (
          <EmbedFacade descriptor={descriptor} onLoad={() => setHasLoaded(true)} />
        )}
      </RichBoundary>
    </span>
  )
}

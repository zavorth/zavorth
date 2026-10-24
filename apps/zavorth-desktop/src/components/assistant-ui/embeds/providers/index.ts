import { instagram } from './instagram'
import { maps } from './maps'
import { pinterest } from './pinterest'
import { spotify } from './spotify'
import { tiktok } from './tiktok'
import { twitter } from './twitter'
import type { EmbedDescriptor, EmbedMatcher } from './types'
import { vimeo } from './vimeo'
import { youtube } from './youtube'

export type { EmbedDescriptor, EmbedProvider, EmbedRenderer, FrameEmbed, TweetEmbed } from './types'

const PROVIDER_MATCHERS: EmbedMatcher[] = [youtube, vimeo, instagram, pinterest, tiktok, twitter, spotify, maps]

function parseHttpUrl(raw: string): URL | null {
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

export function detectEmbed(rawUrl: string | null | undefined): EmbedDescriptor | null {
  if (!rawUrl) {
    return null
  }

  const parsed = parseHttpUrl(rawUrl)
  if (!parsed) {
    return null
  }

  for (const matcher of PROVIDER_MATCHERS) {
    const descriptor = matcher(parsed)
    if (descriptor) {
      return descriptor
    }
  }

  return null
}

export function isEmbeddableUrl(rawUrl: string | null | undefined): boolean {
  return detectEmbed(rawUrl) !== null
}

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

const REGISTERED_EMBED_MATCHERS: readonly EmbedMatcher[] = [
  youtube,
  vimeo,
  instagram,
  pinterest,
  tiktok,
  twitter,
  spotify,
  maps
]

function parseSanitizedUrl(raw: string): URL | null {
  try {
    const candidate = new URL(raw)
    return candidate.protocol === 'http:' || candidate.protocol === 'https:' ? candidate : null
  } catch {
    return null
  }
}

export function detectEmbed(rawUrl: string | null | undefined): EmbedDescriptor | null {
  if (!rawUrl) {
    return null
  }

  const parsed = parseSanitizedUrl(rawUrl)
  if (!parsed) {
    return null
  }

  for (const matcher of REGISTERED_EMBED_MATCHERS) {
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

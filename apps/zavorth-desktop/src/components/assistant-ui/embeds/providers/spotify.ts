import { bareHost, type EmbedMatcher } from './types'

const COMPACT_PLAYER_HEIGHT = 152
const VALID_SPOTIFY_EMBED_TYPES = new Set(['album', 'artist', 'episode', 'playlist', 'show', 'track'])

export const spotify: EmbedMatcher = url => {
  if (bareHost(url.hostname) !== 'open.spotify.com') {
    return null
  }

  const segments = url.pathname.split('/').filter(Boolean)
  const startIndex = segments[0]?.startsWith('intl-') ? 1 : 0
  const type = segments[startIndex] || ''
  const id = segments[startIndex + 1] || ''

  if (!VALID_SPOTIFY_EMBED_TYPES.has(type) || !/^[A-Za-z0-9]+$/.test(id)) {
    return null
  }

  return {
    embedUrl: `https://open.spotify.com/embed/${type}/${id}`,
    height: COMPACT_PLAYER_HEIGHT,
    id: `spotify:${type}:${id}`,
    label: 'Spotify',
    maxWidth: 480,
    provider: 'spotify',
    renderer: 'frame',
    sourceUrl: url.toString()
  }
}

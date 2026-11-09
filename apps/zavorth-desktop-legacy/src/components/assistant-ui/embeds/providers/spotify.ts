import { bareHost, type EmbedMatcher } from './types'

const COMPACT_PLAYER_HEIGHT = 152
const SUPPORTED_SPOTIFY_MEDIA_TYPES = new Set(['album', 'artist', 'episode', 'playlist', 'show', 'track'])

export const spotify: EmbedMatcher = url => {
  if (bareHost(url.hostname) !== 'open.spotify.com') {
    return null
  }

  const segments = url.pathname.split('/').filter(Boolean)
  const offset = segments[0]?.startsWith('intl-') ? 1 : 0
  const mediaType = segments[offset] || ''
  const mediaId = segments[offset + 1] || ''

  if (!SUPPORTED_SPOTIFY_MEDIA_TYPES.has(mediaType) || !/^[A-Za-z0-9]+$/.test(mediaId)) {
    return null
  }

  return {
    embedUrl: `https://open.spotify.com/embed/${mediaType}/${mediaId}`,
    height: COMPACT_PLAYER_HEIGHT,
    id: `spotify:${mediaType}:${mediaId}`,
    label: 'Spotify',
    maxWidth: 480,
    provider: 'spotify',
    renderer: 'frame',
    sourceUrl: url.toString()
  }
}

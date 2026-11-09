import { bareHost, type EmbedMatcher } from './types'

export const tiktok: EmbedMatcher = url => {
  if (bareHost(url.hostname) !== 'tiktok.com') {
    return null
  }

  const segments = url.pathname.split('/').filter(Boolean)
  const videoIndex = segments.indexOf('video')
  const videoId = videoIndex >= 0 ? segments[videoIndex + 1] : ''

  if (!/^\d+$/.test(videoId || '')) {
    return null
  }

  return {
    aspectRatio: 9 / 16,
    embedUrl: `https://www.tiktok.com/player/v1/${videoId}`,
    id: `tiktok:${videoId}`,
    label: 'TikTok',
    maxWidth: 365,
    provider: 'tiktok',
    renderer: 'frame',
    sourceUrl: url.toString()
  }
}

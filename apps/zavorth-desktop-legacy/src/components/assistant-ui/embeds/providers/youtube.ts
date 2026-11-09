import { bareHost, type EmbedMatcher } from './types'

const YOUTUBE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/

function parseStartTimeInSeconds(paramValue: string | null): number | undefined {
  if (!paramValue) {
    return undefined
  }

  if (/^\d+$/.test(paramValue)) {
    return Number(paramValue)
  }

  const durationMatch = paramValue.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  if (!durationMatch || !durationMatch[0]) {
    return undefined
  }

  const hours = Number(durationMatch[1] || 0)
  const minutes = Number(durationMatch[2] || 0)
  const seconds = Number(durationMatch[3] || 0)
  const total = hours * 3600 + minutes * 60 + seconds

  return total > 0 ? total : undefined
}

export const youtube: EmbedMatcher = url => {
  const host = bareHost(url.hostname)
  const segments = url.pathname.split('/').filter(Boolean)
  let videoId = ''

  if (host === 'youtu.be') {
    videoId = segments[0] || ''
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (segments[0] === 'watch') {
      videoId = url.searchParams.get('v') || ''
    } else if (['embed', 'shorts', 'live', 'v'].includes(segments[0] || '')) {
      videoId = segments[1] || ''
    }
  } else {
    return null
  }

  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    return null
  }

  const queryParams = new URLSearchParams({ modestbranding: '1', rel: '0' })
  const startOffset = parseStartTimeInSeconds(url.searchParams.get('t') || url.searchParams.get('start'))
  if (startOffset) {
    queryParams.set('start', String(startOffset))
  }

  return {
    aspectRatio: 16 / 9,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?${queryParams.toString()}`,
    id: `youtube:${videoId}`,
    label: 'YouTube',
    maxWidth: 640,
    provider: 'youtube',
    renderer: 'frame',
    sourceUrl: url.toString()
  }
}

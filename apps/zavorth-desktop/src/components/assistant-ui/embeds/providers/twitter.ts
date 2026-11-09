import { bareHost, type EmbedMatcher } from './types'

export const twitter: EmbedMatcher = url => {
  const host = bareHost(url.hostname)

  if (host !== 'twitter.com' && host !== 'x.com') {
    return null
  }

  const segments = url.pathname.split('/').filter(Boolean)
  const statusIndex = segments.indexOf('status')
  const tweetId = statusIndex >= 0 ? segments[statusIndex + 1] : ''

  if (!/^\d+$/.test(tweetId || '')) {
    return null
  }

  return {
    id: `twitter:${tweetId}`,
    label: 'X',
    maxWidth: 480,
    provider: 'twitter',
    renderer: 'tweet',
    sourceUrl: url.toString(),
    tweetId
  }
}

import { bareHost, type EmbedMatcher } from './types'

export const pinterest: EmbedMatcher = url => {
  if (!bareHost(url.hostname).includes('pinterest.')) {
    return null
  }

  const pathSegments = url.pathname.split('/').filter(Boolean)
  if (pathSegments[0] !== 'pin' || !/^\d+$/.test(pathSegments[1] || '')) {
    return null
  }

  const pinId = pathSegments[1]

  return {
    embedUrl: `https://assets.pinterest.com/ext/embed.html?id=${pinId}`,
    height: 380,
    id: `pinterest:${pinId}`,
    label: 'Pinterest',
    maxWidth: 236,
    provider: 'pinterest',
    renderer: 'frame',
    sourceUrl: url.toString()
  }
}

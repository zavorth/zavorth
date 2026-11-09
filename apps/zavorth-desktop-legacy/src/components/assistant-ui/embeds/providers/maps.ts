import { bareHost, type EmbedMatcher, type FrameEmbed } from './types'

const COORDINATES_MATCHER = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/

function createGoogleMapsEmbed(url: URL): FrameEmbed | null {
  const host = bareHost(url.hostname)

  if (host !== 'google.com' && host !== 'maps.google.com' && !host.startsWith('google.')) {
    return null
  }

  const isMapsRoute = host.startsWith('maps.') || url.pathname.startsWith('/maps')
  if (!isMapsRoute) {
    return null
  }

  const matchedCoordinates = url.pathname.match(COORDINATES_MATCHER)
  const matchedPlace = url.pathname.match(/\/place\/([^/@]+)/)
  const explicitQuery = url.searchParams.get('q') || url.searchParams.get('query')

  let resolvedQuery = ''
  let resolvedZoom = ''

  if (matchedCoordinates) {
    resolvedQuery = `${matchedCoordinates[1]},${matchedCoordinates[2]}`
    resolvedZoom = matchedCoordinates[3] ? String(Math.round(Number(matchedCoordinates[3]))) : ''
  } else if (explicitQuery) {
    resolvedQuery = explicitQuery
  } else if (matchedPlace) {
    resolvedQuery = decodeURIComponent(matchedPlace[1].replace(/\+/g, ' '))
  }

  if (!resolvedQuery) {
    return null
  }

  const searchParams = new URLSearchParams({ output: 'embed', q: resolvedQuery })
  if (resolvedZoom) {
    searchParams.set('z', resolvedZoom)
  }

  return {
    aspectRatio: 16 / 10,
    embedUrl: `https://maps.google.com/maps?${searchParams.toString()}`,
    id: `googlemaps:${resolvedQuery}${resolvedZoom ? `@${resolvedZoom}` : ''}`,
    label: 'Google Maps',
    maxWidth: 640,
    provider: 'googlemaps',
    renderer: 'frame',
    sourceUrl: url.toString()
  }
}

function createOpenStreetMapEmbed(url: URL): FrameEmbed | null {
  if (bareHost(url.hostname) !== 'openstreetmap.org') {
    return null
  }

  const hashMatch = url.hash.match(/map=(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/)
  if (!hashMatch) {
    return null
  }

  const zoomLevel = Number(hashMatch[1])
  const latitude = Number(hashMatch[2])
  const longitude = Number(hashMatch[3])

  const lonDelta = 360 / 2 ** zoomLevel
  const latDelta = lonDelta / 2

  const boundingBox = [
    longitude - lonDelta / 2,
    latitude - latDelta / 2,
    longitude + lonDelta / 2,
    latitude + latDelta / 2
  ]
    .map(val => val.toFixed(5))
    .join(',')

  const params = new URLSearchParams({ bbox: boundingBox, layer: 'mapnik', marker: `${latitude},${longitude}` })

  return {
    aspectRatio: 16 / 10,
    embedUrl: `https://www.openstreetmap.org/export/embed.html?${params.toString()}`,
    id: `openstreetmap:${latitude},${longitude}@${zoomLevel}`,
    label: 'OpenStreetMap',
    maxWidth: 640,
    provider: 'openstreetmap',
    renderer: 'frame',
    sourceUrl: url.toString()
  }
}

export const maps: EmbedMatcher = url => createGoogleMapsEmbed(url) || createOpenStreetMapEmbed(url)

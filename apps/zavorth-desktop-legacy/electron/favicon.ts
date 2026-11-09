export interface IconCandidate {
  readonly url: string
  readonly score: number
}

export interface FaviconIo {
  readonly fetchText: (url: string) => Promise<string>
  readonly fetchImage: (url: string) => Promise<{ bytes: Uint8Array; mime: string } | null>
}

const VECTOR_ICON_PRIORITY = 1024
const RESIZABLE_VECTOR_SCORE = 512
const TOUCH_ICON_BASE_SCORE = 180
const UNEXPRESSED_ICON_SCORE = 96
const GUESS_ENDPOINT_BASE_SCORE = 48
const MAXIMUM_ICON_DIMENSION_CAP = 512

export class HostSecurityClassifier {
  private static readonly RFC1918_PREFIXES = ['10.', '192.168.', '169.254.']

  public static isPublicHttpTarget(rawTargetUrl: string): boolean {
    let parsed: URL
    try {
      parsed = new URL(rawTargetUrl)
    } catch {
      return false
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false
    }

    const domain = parsed.hostname.toLowerCase()

    if (
      domain === 'localhost' ||
      domain === '::1' ||
      domain.endsWith('.local') ||
      domain.endsWith('.internal') ||
      !domain.includes('.')
    ) {
      return false
    }

    if (domain.startsWith('127.')) return false
    for (const prefix of this.RFC1918_PREFIXES) {
      if (domain.startsWith(prefix)) return false
    }

    if (/^172\.(1[6-9]|2\d|3[01])\./.test(domain)) {
      return false
    }

    return true
  }
}

export function isPublicHttpUrl(raw: string): boolean {
  return HostSecurityClassifier.isPublicHttpTarget(raw)
}

function resolveAbsoluteUrl(hrefValue: string, originBase: string): string {
  try {
    const parsed = new URL(hrefValue.trim(), originBase)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : ''
  } catch {
    return ''
  }
}

export function largestDeclaredSize(sizes: string): number {
  let highestDimension = 0
  const sizeTokens = sizes.toLowerCase().split(/\s+/)

  for (const token of sizeTokens) {
    if (token === 'any') {
      highestDimension = Math.max(highestDimension, RESIZABLE_VECTOR_SCORE)
      continue
    }

    const [firstSegment] = token.split('x')
    const parsedNumber = Number(firstSegment)
    if (Number.isFinite(parsedNumber)) {
      highestDimension = Math.max(highestDimension, parsedNumber)
    }
  }

  return highestDimension
}

function extractHtmlAttribute(tagSnippet: string, attributeName: string): string {
  const attributeRegex = new RegExp(`\\b${attributeName}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i')
  const matchResult = tagSnippet.match(attributeRegex)
  if (!matchResult) return ''
  return matchResult.slice(2).find(Boolean) ?? ''
}

function computeCandidateScore(relAttr: string, typeAttr: string, sizesAttr: string): number {
  if (typeAttr.includes('svg') || relAttr.includes('mask-icon')) {
    return VECTOR_ICON_PRIORITY
  }

  const declaredEdge = largestDeclaredSize(sizesAttr)
  if (declaredEdge > 0) {
    return Math.min(declaredEdge, MAXIMUM_ICON_DIMENSION_CAP)
  }

  if (relAttr.includes('apple-touch-icon')) {
    return TOUCH_ICON_BASE_SCORE
  }

  return UNEXPRESSED_ICON_SCORE
}

export function iconCandidatesFromHtml(html: string, pageUrl: string): IconCandidate[] {
  const baseTagMatch = html.match(/<base\b[^>]*>/i)
  const explicitBase = baseTagMatch ? extractHtmlAttribute(baseTagMatch[0], 'href') : ''
  const baseTarget = resolveAbsoluteUrl(explicitBase, pageUrl) || pageUrl

  const discoveredCandidates: IconCandidate[] = []
  const linkElements = html.match(/<link\b[^>]*>/gi) ?? []

  for (const linkTag of linkElements) {
    const relValue = extractHtmlAttribute(linkTag, 'rel').toLowerCase()
    const isIconRelation = /\b(icon|shortcut icon|apple-touch-icon|apple-touch-icon-precomposed|fluid-icon|mask-icon)\b/.test(
      relValue
    )
    if (!isIconRelation) continue

    const destinationUrl = resolveAbsoluteUrl(extractHtmlAttribute(linkTag, 'href'), baseTarget)
    if (!destinationUrl) continue

    const mimeType = extractHtmlAttribute(linkTag, 'type').toLowerCase()
    const sizesValue = extractHtmlAttribute(linkTag, 'sizes')

    discoveredCandidates.push({
      score: computeCandidateScore(relValue, mimeType, sizesValue),
      url: destinationUrl
    })
  }

  return discoveredCandidates
}

export function manifestUrlFromHtml(html: string, pageUrl: string): string {
  const links = html.match(/<link\b[^>]*>/gi) ?? []
  for (const tag of links) {
    const relValue = extractHtmlAttribute(tag, 'rel')
    if (/\bmanifest\b/i.test(relValue)) {
      return resolveAbsoluteUrl(extractHtmlAttribute(tag, 'href'), pageUrl)
    }
  }
  return ''
}

export function iconCandidatesFromManifest(raw: string, manifestUrl: string): IconCandidate[] {
  let manifestPayload: Record<string, unknown>
  try {
    manifestPayload = JSON.parse(raw)
  } catch {
    return []
  }

  const iconsCollection = manifestPayload.icons
  if (!Array.isArray(iconsCollection)) {
    return []
  }

  const manifestCandidates: IconCandidate[] = []
  for (const iconItem of iconsCollection) {
    const rawSrc = typeof iconItem?.src === 'string' ? iconItem.src : ''
    const resolvedUrl = resolveAbsoluteUrl(rawSrc, manifestUrl)
    if (!resolvedUrl) continue

    const rawType = typeof iconItem?.type === 'string' ? iconItem.type.toLowerCase() : ''
    const rawSizes = typeof iconItem?.sizes === 'string' ? iconItem.sizes : ''

    manifestCandidates.push({
      score: computeCandidateScore('', rawType, rawSizes),
      url: resolvedUrl
    })
  }

  return manifestCandidates
}

export function fallbackIconCandidates(pageUrl: string): IconCandidate[] {
  let parsedTarget: URL
  try {
    parsedTarget = new URL(pageUrl)
  } catch {
    return []
  }

  const hostParts = parsedTarget.hostname.split('.')
  const apexDomain = hostParts.length > 2
    ? `${parsedTarget.protocol}//${hostParts.slice(-2).join('.')}`
    : parsedTarget.origin

  const distinctOrigins = Array.from(new Set([parsedTarget.origin, apexDomain]))

  return distinctOrigins.flatMap(origin => [
    { score: GUESS_ENDPOINT_BASE_SCORE + 2, url: `${origin}/apple-touch-icon.png` },
    { score: GUESS_ENDPOINT_BASE_SCORE + 1, url: `${origin}/apple-touch-icon-precomposed.png` },
    { score: GUESS_ENDPOINT_BASE_SCORE, url: `${origin}/favicon.ico` },
    { score: GUESS_ENDPOINT_BASE_SCORE - 1, url: `${origin}/favicon.png` }
  ])
}

export function rankCandidates(candidates: IconCandidate[], limit = 6): IconCandidate[] {
  const deduplicatedScores = new Map<string, number>()

  for (const entry of candidates) {
    const currentHigh = deduplicatedScores.get(entry.url) ?? 0
    if (entry.score > currentHigh) {
      deduplicatedScores.set(entry.url, entry.score)
    }
  }

  return Array.from(deduplicatedScores.entries())
    .map(([url, score]) => ({ score, url }))
    .sort((entryA, entryB) => entryB.score - entryA.score)
    .slice(0, limit)
}

export function sniffImageMime(bytes: Uint8Array): string {
  const matchSignature = (offset: number, ...expectedBytes: number[]): boolean =>
    expectedBytes.every((b, i) => bytes[offset + i] === b)

  if (matchSignature(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (matchSignature(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (matchSignature(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  if (matchSignature(0, 0x00, 0x00, 0x01, 0x00)) return 'image/x-icon'
  if (matchSignature(0, 0x52, 0x49, 0x46, 0x46) && matchSignature(8, 0x57, 0x45, 0x42, 0x50)) {
    return 'image/webp'
  }

  const previewSlice = new TextDecoder().decode(bytes.subarray(0, 1024)).toLowerCase()
  return previewSlice.includes('<svg') ? 'image/svg+xml' : ''
}

export function imageMime(declared: string, bytes: Uint8Array): string {
  if (bytes.length < 48) return ''

  const detected = sniffImageMime(bytes)
  if (detected) return detected

  if (declared.toLowerCase().includes('svg')) {
    return 'image/svg+xml'
  }

  return ''
}

export const toDataUrl = (mime: string, bytes: Uint8Array): string =>
  `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`

export async function resolveFavicon(pageUrl: string, io: FaviconIo): Promise<string> {
  if (!HostSecurityClassifier.isPublicHttpTarget(pageUrl)) {
    return ''
  }

  const rawCandidates: IconCandidate[] = []
  const initialHtml = await io.fetchText(pageUrl).catch(() => '')

  if (initialHtml) {
    rawCandidates.push(...iconCandidatesFromHtml(initialHtml, pageUrl))
    const manifestTarget = manifestUrlFromHtml(initialHtml, pageUrl)

    if (manifestTarget) {
      const manifestBody = await io.fetchText(manifestTarget).catch(() => '')
      if (manifestBody) {
        rawCandidates.push(...iconCandidatesFromManifest(manifestBody, manifestTarget))
      }
    }
  }

  rawCandidates.push(...fallbackIconCandidates(pageUrl))

  for (const candidate of rankCandidates(rawCandidates)) {
    const downloadedAsset = await io.fetchImage(candidate.url).catch(() => null)
    if (!downloadedAsset) continue

    const verifiedMime = imageMime(downloadedAsset.mime, downloadedAsset.bytes)
    if (verifiedMime) {
      return toDataUrl(verifiedMime, downloadedAsset.bytes)
    }
  }

  return ''
}

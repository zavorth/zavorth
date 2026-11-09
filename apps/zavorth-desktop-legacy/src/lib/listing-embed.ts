const CEILING_IMAGE_COUNT = 40
const CEILING_LIST_COUNT = 12
const CEILING_LISTINGS_COUNT = 24
const MAXIMUM_STRING_LENGTH = 400

export interface ListingLink {
  label: string
  url: string
}

export interface Listing {
  address: string
  price?: string
  beds?: number
  baths?: number
  size?: string
  note?: string
  facts: string[]
  catches: string[]
  images: string[]
  links: ListingLink[]
  id: string
}

function cleanTextProperty(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined
  }
  const processed = raw.trim().slice(0, MAXIMUM_STRING_LENGTH)
  return processed || undefined
}

function parseNumericCount(raw: unknown): number | undefined {
  const numeric = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : NaN
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 99) {
    return undefined
  }
  return Math.round(numeric * 10) / 10
}

function parseSecureWebUrl(raw: unknown): string | undefined {
  const textVal = cleanTextProperty(raw)
  if (!textVal) {
    return undefined
  }

  try {
    const parsedUri = new URL(textVal)
    return parsedUri.protocol === 'https:' || parsedUri.protocol === 'http:'
      ? parsedUri.toString()
      : undefined
  } catch {
    return undefined
  }
}

function extractStringCollection(raw: unknown, maxItems = CEILING_LIST_COUNT): string[] {
  if (!Array.isArray(raw)) {
    const single = cleanTextProperty(raw)
    return single ? [single] : []
  }

  const results: string[] = []
  for (const entry of raw) {
    const item = cleanTextProperty(entry)
    if (item) {
      results.push(item)
    }
    if (results.length >= maxItems) {
      break
    }
  }

  return results
}

function extractUrlCollection(raw: unknown, maxItems = CEILING_IMAGE_COUNT): string[] {
  const urls: string[] = []
  const candidates = Array.isArray(raw) ? raw : [raw]

  for (const item of candidates) {
    const validUrl = parseSecureWebUrl(item)
    if (validUrl && !urls.includes(validUrl)) {
      urls.push(validUrl)
    }
    if (urls.length >= maxItems) {
      break
    }
  }

  return urls
}

export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return 'Listing'
  }
}

function extractLinkCollection(raw: unknown): ListingLink[] {
  const links: ListingLink[] = []
  const items = Array.isArray(raw) ? raw : [raw]

  for (const candidate of items) {
    const targetUrl = parseSecureWebUrl(
      typeof candidate === 'object' && candidate !== null
        ? (candidate as { url?: unknown }).url
        : candidate
    )

    if (!targetUrl || links.some(existing => existing.url === targetUrl)) {
      continue
    }

    const title =
      (typeof candidate === 'object' && candidate !== null
        ? cleanTextProperty((candidate as { label?: unknown }).label)
        : undefined) ?? hostLabel(targetUrl)

    links.push({ label: title, url: targetUrl })

    if (links.length >= CEILING_LIST_COUNT) {
      break
    }
  }

  return links
}

function assembleListingEntry(itemPayload: unknown, seqIndex: number): Listing | null {
  if (typeof itemPayload !== 'object' || itemPayload === null || Array.isArray(itemPayload)) {
    return null
  }

  const record = itemPayload as Record<string, unknown>
  const headlineAddress = cleanTextProperty(record.address) ?? cleanTextProperty(record.title)

  if (!headlineAddress) {
    return null
  }

  return {
    address: headlineAddress,
    baths: parseNumericCount(record.baths),
    beds: parseNumericCount(record.beds),
    catches: extractStringCollection(record.catches),
    facts: extractStringCollection(record.facts),
    id: cleanTextProperty(record.id) ?? `${headlineAddress}:${seqIndex}`,
    images: extractUrlCollection(record.images ?? record.image),
    links: extractLinkCollection(record.links ?? record.url),
    note: cleanTextProperty(record.note) ?? cleanTextProperty(record.why),
    price: cleanTextProperty(record.price),
    size: cleanTextProperty(record.size) ?? cleanTextProperty(record.sqft)
  }
}

export function parseListings(rawFence: string): Listing[] {
  let parsedJson: unknown

  try {
    parsedJson = JSON.parse(rawFence)
  } catch {
    return []
  }

  const rawListings = Array.isArray(parsedJson)
    ? parsedJson
    : typeof parsedJson === 'object' &&
        parsedJson !== null &&
        Array.isArray((parsedJson as { listings?: unknown }).listings)
      ? (parsedJson as { listings: unknown[] }).listings
      : [parsedJson]

  const parsedListings: Listing[] = []
  const boundedEntries = rawListings.slice(0, CEILING_LISTINGS_COUNT)

  for (const [seq, item] of boundedEntries.entries()) {
    const validatedListing = assembleListingEntry(item, seq)
    if (validatedListing) {
      parsedListings.push(validatedListing)
    }
  }

  return parsedListings
}

export function specLine(listing: Listing): string {
  const parts: string[] = []

  if (listing.beds !== undefined) {
    parts.push(`${listing.beds} bd`)
  }

  if (listing.baths !== undefined) {
    parts.push(`${listing.baths} ba`)
  }

  if (listing.size) {
    parts.push(listing.size)
  }

  return parts.join(' · ')
}

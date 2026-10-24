const MAX_GALLERY_IMAGES = 40
const MAX_ITEM_ENTRIES = 12
const MAX_PARSED_LISTINGS = 24
const MAX_PROSE_LENGTH = 400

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

function sanitizeTextValue(val: unknown): string | undefined {
  if (typeof val !== 'string') {
    return undefined
  }
  const clean = val.trim().slice(0, MAX_PROSE_LENGTH)
  return clean || undefined
}

function parseUnitCount(val: unknown): number | undefined {
  const num = typeof val === 'number' ? val : typeof val === 'string' ? Number(val.trim()) : NaN
  if (!Number.isFinite(num) || num <= 0 || num > 99) {
    return undefined
  }
  return Math.round(num * 10) / 10
}

function parseValidHttpUrl(val: unknown): string | undefined {
  const str = sanitizeTextValue(val)
  if (!str) {
    return undefined
  }

  try {
    const parsed = new URL(str)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined
  } catch {
    return undefined
  }
}

function extractStringCollection(val: unknown, limit = MAX_ITEM_ENTRIES): string[] {
  if (!Array.isArray(val)) {
    const single = sanitizeTextValue(val)
    return single ? [single] : []
  }

  const items: string[] = []
  for (const entry of val) {
    const text = sanitizeTextValue(entry)
    if (text) {
      items.push(text)
    }
    if (items.length >= limit) {
      break
    }
  }
  return items
}

function extractUrlCollection(val: unknown, limit = MAX_GALLERY_IMAGES): string[] {
  const list = Array.isArray(val) ? val : [val]
  const urls: string[] = []

  for (const item of list) {
    const url = parseValidHttpUrl(item)
    if (url && !urls.includes(url)) {
      urls.push(url)
    }
    if (urls.length >= limit) {
      break
    }
  }
  return urls
}

export function hostLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '')
  } catch {
    return 'Listing'
  }
}

function extractLinkCollection(val: unknown): ListingLink[] {
  const list = Array.isArray(val) ? val : [val]
  const links: ListingLink[] = []

  for (const item of list) {
    const url = parseValidHttpUrl(typeof item === 'object' && item !== null ? (item as { url?: unknown }).url : item)
    if (!url || links.some(existing => existing.url === url)) {
      continue
    }

    const explicitLabel =
      typeof item === 'object' && item !== null ? sanitizeTextValue((item as { label?: unknown }).label) : undefined

    links.push({
      label: explicitLabel ?? hostLabel(url),
      url
    })

    if (links.length >= MAX_ITEM_ENTRIES) {
      break
    }
  }

  return links
}

function normalizeRawListing(raw: unknown, index: number): Listing | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null
  }

  const dict = raw as Record<string, unknown>
  const address = sanitizeTextValue(dict.address) ?? sanitizeTextValue(dict.title)

  if (!address) {
    return null
  }

  return {
    address,
    baths: parseUnitCount(dict.baths),
    beds: parseUnitCount(dict.beds),
    catches: extractStringCollection(dict.catches),
    facts: extractStringCollection(dict.facts),
    id: sanitizeTextValue(dict.id) ?? `${address}:${index}`,
    images: extractUrlCollection(dict.images ?? dict.image),
    links: extractLinkCollection(dict.links ?? dict.url),
    note: sanitizeTextValue(dict.note) ?? sanitizeTextValue(dict.why),
    price: sanitizeTextValue(dict.price),
    size: sanitizeTextValue(dict.size) ?? sanitizeTextValue(dict.sqft)
  }
}

export function parseListings(rawCode: string): Listing[] {
  let parsedJson: unknown

  try {
    parsedJson = JSON.parse(rawCode)
  } catch {
    return []
  }

  const elements = Array.isArray(parsedJson)
    ? parsedJson
    : typeof parsedJson === 'object' && parsedJson !== null && Array.isArray((parsedJson as { listings?: unknown }).listings)
      ? (parsedJson as { listings: unknown[] }).listings
      : [parsedJson]

  const output: Listing[] = []

  for (const [idx, item] of elements.slice(0, MAX_PARSED_LISTINGS).entries()) {
    const listing = normalizeRawListing(item, idx)
    if (listing) {
      output.push(listing)
    }
  }

  return output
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

/**
 * Zavorth Embedded Image Parsing & Base64 Extractor.
 * Extracts data URLs, cleans transcript payloads, and separates attachment references.
 */

const BASE64_DATA_URL_REGEX = /^data:([\w./+-]+);base64,(.*)$/i
const DATA_IMAGE_PREFIX = 'data:image/'
const BASE64_SEPARATOR = ';base64,'
const MIN_BASE64_LENGTH = 64
const JSON_URL_OPENING_PATTERN = /\{\s*"type"\s*:\s*"image_url"\s*,\s*"image_url"\s*:\s*\{\s*"url"\s*:\s*"$/
const JSON_URL_CLOSING_PATTERN = /^"\s*\}\s*\}/
const JSON_OPEN_LOOKBACK = 96
const JSON_CLOSE_LOOKAHEAD = 16

export const DATA_IMAGE_URL_RE = /^data:image\/[\w.+-]+;base64,/i

export interface EmbeddedImageExtraction {
  cleanedText: string
  images: string[]
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const parsedMatch = BASE64_DATA_URL_REGEX.exec(dataUrl.trim())
  if (!parsedMatch) {
    return null
  }

  try {
    const rawBinary = atob(parsedMatch[2])
    const bytesArray = new Uint8Array(rawBinary.length)
    for (let i = 0; i < rawBinary.length; i += 1) {
      bytesArray[i] = rawBinary.charCodeAt(i)
    }
    return new Blob([bytesArray], { type: parsedMatch[1] })
  } catch {
    return null
  }
}

function isValidMimeCode(charCode: number): boolean {
  return (
    (charCode >= 48 && charCode <= 57) ||
    (charCode >= 65 && charCode <= 90) ||
    (charCode >= 97 && charCode <= 122) ||
    charCode === 43 ||
    charCode === 45 ||
    charCode === 46 ||
    charCode === 95
  )
}

function isValidBase64Code(charCode: number): boolean {
  return (
    (charCode >= 48 && charCode <= 57) ||
    (charCode >= 65 && charCode <= 90) ||
    (charCode >= 97 && charCode <= 122) ||
    charCode === 43 ||
    charCode === 47 ||
    charCode === 61
  )
}

function scanDataImageUrl(content: string, offset: number): { end: number; url: string } | null {
  if (!content.startsWith(DATA_IMAGE_PREFIX, offset)) {
    return null
  }

  let pos = offset + DATA_IMAGE_PREFIX.length
  while (pos < content.length && isValidMimeCode(content.charCodeAt(pos))) {
    pos += 1
  }

  if (pos === offset + DATA_IMAGE_PREFIX.length || !content.startsWith(BASE64_SEPARATOR, pos)) {
    return null
  }

  pos += BASE64_SEPARATOR.length
  const base64Index = pos

  while (pos < content.length && isValidBase64Code(content.charCodeAt(pos))) {
    pos += 1
  }

  if (pos - base64Index < MIN_BASE64_LENGTH) {
    return null
  }

  return { end: pos, url: content.slice(offset, pos) }
}

function determineExtractionRange(source: string, startPos: number, endPos: number): { start: number; end: number } {
  let initialStart = startPos
  let initialEnd = endPos
  const lookbackStart = Math.max(0, startPos - JSON_OPEN_LOOKBACK)
  const matchOpen = source.slice(lookbackStart, startPos).match(JSON_URL_OPENING_PATTERN)

  if (matchOpen?.index !== undefined) {
    const matchClose = source.slice(endPos, endPos + JSON_CLOSE_LOOKAHEAD).match(JSON_URL_CLOSING_PATTERN)
    if (matchClose) {
      initialStart = lookbackStart + matchOpen.index
      initialEnd = endPos + matchClose[0].length
    }
  }

  return { start: initialStart, end: initialEnd }
}

export function extractEmbeddedImages(text: string): EmbeddedImageExtraction {
  if (!text || !text.includes(DATA_IMAGE_PREFIX)) {
    return { cleanedText: text, images: [] }
  }

  const collectedImages: string[] = []
  const textSegments: string[] = []
  let appendIndex = 0
  let searchIndex = 0

  while (searchIndex < text.length) {
    const startIndex = text.indexOf(DATA_IMAGE_PREFIX, searchIndex)
    if (startIndex === -1) {
      break
    }

    const imageRef = scanDataImageUrl(text, startIndex)
    if (!imageRef) {
      searchIndex = startIndex + DATA_IMAGE_PREFIX.length
      continue
    }

    const boundRange = determineExtractionRange(text, startIndex, imageRef.end)
    textSegments.push(text.slice(appendIndex, boundRange.start))
    collectedImages.push(imageRef.url)
    appendIndex = boundRange.end
    searchIndex = boundRange.end
  }

  if (collectedImages.length === 0) {
    return { cleanedText: text, images: [] }
  }

  textSegments.push(text.slice(appendIndex))
  return { cleanedText: textSegments.join(''), images: collectedImages }
}

export function embeddedImageUrls(text: string): string[] {
  return extractEmbeddedImages(text).images
}

export function textWithoutEmbeddedImages(text: string): string {
  return extractEmbeddedImages(text).cleanedText
}

const IMAGE_DIRECTIVE_PATTERN = /^@image:[^\n]*\n?/gm
const SCREENSHOT_PLACEHOLDER_PATTERN = /^\[screenshot\]\n?/gm

export function extractImageRefs(rawContent: string): { cleanedText: string; refs: string[] } {
  const extractedDirectives: string[] = []

  let processed = rawContent.replace(IMAGE_DIRECTIVE_PATTERN, matchedDirective => {
    extractedDirectives.push(matchedDirective.trim())
    return ''
  })

  if (extractedDirectives.length > 0) {
    processed = processed.replace(SCREENSHOT_PLACEHOLDER_PATTERN, '')
  }

  return { cleanedText: processed, refs: extractedDirectives }
}

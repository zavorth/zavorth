const DATA_URL_EXPRESSION = /^data:([\w./+-]+);base64,(.*)$/i
const DATA_IMAGE_PREFIX = 'data:image/'
const BASE64_INDICATOR = ';base64,'
const MINIMUM_BASE64_LENGTH = 64
const JSON_IMAGE_HEAD_PATTERN = /\{\s*"type"\s*:\s*"image_url"\s*,\s*"image_url"\s*:\s*\{\s*"url"\s*:\s*"$/
const JSON_IMAGE_TAIL_PATTERN = /^"\s*\}\s*\}/
const JSON_HEAD_MAX_SCAN = 96
const JSON_TAIL_MAX_SCAN = 16

export const DATA_IMAGE_URL_RE = /^data:image\/[\w.+-]+;base64,/i

export interface EmbeddedImageExtraction {
  cleanedText: string
  images: string[]
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const parsed = DATA_URL_EXPRESSION.exec(dataUrl.trim())
  if (!parsed) {
    return null
  }

  try {
    const rawBinary = atob(parsed[2])
    const byteStorage = new Uint8Array(rawBinary.length)

    for (let idx = 0; idx < rawBinary.length; idx++) {
      byteStorage[idx] = rawBinary.charCodeAt(idx)
    }

    return new Blob([byteStorage], { type: parsed[1] })
  } catch {
    return null
  }
}

function isValidImageMimeChar(charValue: number): boolean {
  return (
    (charValue >= 48 && charValue <= 57) ||
    (charValue >= 65 && charValue <= 90) ||
    (charValue >= 97 && charValue <= 122) ||
    charValue === 43 ||
    charValue === 45 ||
    charValue === 46 ||
    charValue === 95
  )
}

function isValidBase64Char(charValue: number): boolean {
  return (
    (charValue >= 48 && charValue <= 57) ||
    (charValue >= 65 && charValue <= 90) ||
    (charValue >= 97 && charValue <= 122) ||
    charValue === 43 ||
    charValue === 47 ||
    charValue === 61
  )
}

function scanDataImageUrl(content: string, offset: number): { end: number; url: string } | null {
  if (!content.startsWith(DATA_IMAGE_PREFIX, offset)) {
    return null
  }

  let index = offset + DATA_IMAGE_PREFIX.length
  while (index < content.length && isValidImageMimeChar(content.charCodeAt(index))) {
    index++
  }

  if (index === offset + DATA_IMAGE_PREFIX.length || !content.startsWith(BASE64_INDICATOR, index)) {
    return null
  }

  index += BASE64_INDICATOR.length
  const base64Start = index

  while (index < content.length && isValidBase64Char(content.charCodeAt(index))) {
    index++
  }

  if (index - base64Start < MINIMUM_BASE64_LENGTH) {
    return null
  }

  return {
    end: index,
    url: content.slice(offset, index)
  }
}

function computeImageRemovalSpan(text: string, rawStart: number, rawEnd: number): { end: number; start: number } {
  let startOffset = rawStart
  let endOffset = rawEnd

  const searchHeadStart = Math.max(0, rawStart - JSON_HEAD_MAX_SCAN)
  const headMatch = text.slice(searchHeadStart, rawStart).match(JSON_IMAGE_HEAD_PATTERN)

  if (headMatch?.index !== undefined) {
    const tailMatch = text.slice(rawEnd, rawEnd + JSON_TAIL_MAX_SCAN).match(JSON_IMAGE_TAIL_PATTERN)
    if (tailMatch) {
      startOffset = searchHeadStart + headMatch.index
      endOffset = rawEnd + tailMatch[0].length
    }
  }

  return { end: endOffset, start: startOffset }
}

export function extractEmbeddedImages(text: string): EmbeddedImageExtraction {
  if (!text || !text.includes(DATA_IMAGE_PREFIX)) {
    return { cleanedText: text, images: [] }
  }

  const collectedImages: string[] = []
  const textSegments: string[] = []
  let writeOffset = 0
  let searchOffset = 0

  while (searchOffset < text.length) {
    const nextStart = text.indexOf(DATA_IMAGE_PREFIX, searchOffset)
    if (nextStart === -1) {
      break
    }

    const detected = scanDataImageUrl(text, nextStart)
    if (!detected) {
      searchOffset = nextStart + DATA_IMAGE_PREFIX.length
      continue
    }

    const boundary = computeImageRemovalSpan(text, nextStart, detected.end)
    textSegments.push(text.slice(writeOffset, boundary.start))
    collectedImages.push(detected.url)
    writeOffset = boundary.end
    searchOffset = boundary.end
  }

  if (collectedImages.length === 0) {
    return { cleanedText: text, images: [] }
  }

  textSegments.push(text.slice(writeOffset))

  return {
    cleanedText: textSegments.join(''),
    images: collectedImages
  }
}

export function embeddedImageUrls(text: string): string[] {
  return extractEmbeddedImages(text).images
}

export function textWithoutEmbeddedImages(text: string): string {
  return extractEmbeddedImages(text).cleanedText
}

const IMAGE_DIRECTIVE_LINE_PATTERN = /^@image:[^\n]*\n?/gm
const SCREENSHOT_LINE_PATTERN = /^\[screenshot\]\n?/gm

export function extractImageRefs(text: string): { cleanedText: string; refs: string[] } {
  const discoveredRefs: string[] = []

  let strippedText = text.replace(IMAGE_DIRECTIVE_LINE_PATTERN, matched => {
    discoveredRefs.push(matched.trim())
    return ''
  })

  if (discoveredRefs.length > 0) {
    strippedText = strippedText.replace(SCREENSHOT_LINE_PATTERN, '')
  }

  return {
    cleanedText: strippedText,
    refs: discoveredRefs
  }
}

const MAXIMUM_ALLOWED_HTML_DEPTH = 300

const VOID_HTML_TAGS = new Set<string>([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr'
])

const HTML_TAG_DISCOVERY_REGEX = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g

export function clampHtmlNestingDepth(sourceMarkup: string): string {
  if (!sourceMarkup.includes('<')) {
    return sourceMarkup
  }

  const openTagsHierarchy: string[] = []
  let currentNestingDepth = 0
  let boundaryOverflowOffset = -1
  let matchGroup: RegExpExecArray | null

  HTML_TAG_DISCOVERY_REGEX.lastIndex = 0

  while ((matchGroup = HTML_TAG_DISCOVERY_REGEX.exec(sourceMarkup)) !== null) {
    const isClosingTag = matchGroup[1] === '/'
    const tagName = matchGroup[2].toLowerCase()
    const isSelfClosing = matchGroup[3].endsWith('/')

    if (isClosingTag) {
      const parentTagIndex = openTagsHierarchy.lastIndexOf(tagName)
      if (parentTagIndex !== -1) {
        currentNestingDepth = parentTagIndex
        openTagsHierarchy.length = parentTagIndex
      }
      continue
    }

    if (isSelfClosing || VOID_HTML_TAGS.has(tagName)) {
      continue
    }

    openTagsHierarchy.push(tagName)
    currentNestingDepth += 1

    if (currentNestingDepth > MAXIMUM_ALLOWED_HTML_DEPTH && boundaryOverflowOffset === -1) {
      boundaryOverflowOffset = matchGroup.index
    }
  }

  if (boundaryOverflowOffset === -1) {
    return sourceMarkup
  }

  const safePrefix = sourceMarkup.slice(0, boundaryOverflowOffset)
  const escapedSuffix = sourceMarkup.slice(boundaryOverflowOffset).replaceAll('<', '&lt;')

  return `${safePrefix}${escapedSuffix}`
}

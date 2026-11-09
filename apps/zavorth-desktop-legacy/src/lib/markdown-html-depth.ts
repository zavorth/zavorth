const CEILING_HTML_NESTING_LEVELS = 300

const VOID_ELEMENT_SET = new Set([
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

const HTML_TAG_SCANNER_PATTERN = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g

export function clampHtmlNestingDepth(text: string): string {
  if (!text.includes('<')) {
    return text
  }

  const openTagsStack: string[] = []
  let activeDepth = 0
  let overflowStartIndex = -1
  let regexMatch: RegExpExecArray | null

  HTML_TAG_SCANNER_PATTERN.lastIndex = 0

  while ((regexMatch = HTML_TAG_SCANNER_PATTERN.exec(text)) !== null) {
    const isClosingTag = regexMatch[1] === '/'
    const tagName = regexMatch[2].toLowerCase()
    const isSelfClosing = regexMatch[3].endsWith('/')

    if (isClosingTag) {
      const matchPos = openTagsStack.lastIndexOf(tagName)
      if (matchPos !== -1) {
        activeDepth = matchPos
        openTagsStack.length = matchPos
      }
      continue
    }

    if (isSelfClosing || VOID_ELEMENT_SET.has(tagName)) {
      continue
    }

    openTagsStack.push(tagName)
    activeDepth += 1

    if (activeDepth > CEILING_HTML_NESTING_LEVELS && overflowStartIndex === -1) {
      overflowStartIndex = regexMatch.index
    }
  }

  if (overflowStartIndex === -1) {
    return text
  }

  return text.slice(0, overflowStartIndex) + text.slice(overflowStartIndex).replaceAll('<', '&lt;')
}

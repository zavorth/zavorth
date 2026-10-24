const EMOJI_GLYPHS_REGEX =
  /(?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]|[\u{FE0F}\u{200D}]|[\u{E0020}-\u{E007F}])+/gu

const CODE_FENCE_REGEX = /```[\s\S]*?(?:```|$)/g
const CODE_BLOCK_SUBSTITUTION = ' code block omitted '
const INLINE_TICK_REGEX = /`([^`]+)`/g
const MARKDOWN_LINK_PATTERN = /\[([^\]]+)\]\(([^)]+)\)/g
const MULTI_NEWLINE_REGEX = /[ \t]*\n{2,}[ \t]*/g
const PUNCTUATED_BREAK_REGEX = /([.!?])([*_~`>"'’”)}\]]*)[ \t]*\n{2,}[ \t]*/g
const SINGLE_LINE_BREAK_REGEX = /[ \t]*\n[ \t]*/g

const VERBOSE_THINKING_PREFIX_REGEX =
  /^\s*(?:\([^)\n]{1,48}\)\s*)?(?:processing|thinking|reasoning|analyzing|pondering|contemplating|musing|cogitating|ruminating|deliberating|mulling|reflecting|computing|synthesizing|formulating|brainstorming)\.\.\.\s*/i

const HYPERLINK_REGEX = /\bhttps?:\/\/\S+/gi
const TABLE_DELIMITER_REGEX = /^:?-{3,}:?$/

interface MarkdownRowInfo {
  blockquoteDepth: number
  cells: string[]
}

function hasUnescapedPipe(str: string, index: number): boolean {
  let slashes = 0
  for (let c = index - 1; c >= 0 && str[c] === '\\'; c -= 1) {
    slashes += 1
  }
  return slashes % 2 === 0
}

function parseRowCells(rowText: string): string[] {
  const result: string[] = []
  let segmentStart = 0

  for (let i = 0; i < rowText.length; i += 1) {
    if (rowText[i] === '|' && hasUnescapedPipe(rowText, i)) {
      result.push(rowText.slice(segmentStart, i).trim())
      segmentStart = i + 1
    }
  }

  result.push(rowText.slice(segmentStart).trim())
  return result
}

function analyzeMarkdownLine(line: string): MarkdownRowInfo | null {
  let workingLine = line
  let quoteLevel = 0

  while (true) {
    const leadingWhitespace = workingLine.match(/^[ \t]*/)?.[0] ?? ''
    if (leadingWhitespace.includes('\t') || leadingWhitespace.length > 3) {
      return null
    }

    workingLine = workingLine.slice(leadingWhitespace.length)
    if (!workingLine.startsWith('>')) {
      break
    }

    quoteLevel += 1
    workingLine = workingLine.slice(1)
    if (workingLine.startsWith(' ')) {
      workingLine = workingLine.slice(1)
    }
  }

  workingLine = workingLine.trimEnd()
  const pipePositions = [...workingLine.matchAll(/\|/g)]
    .map(m => m.index)
    .filter(idx => hasUnescapedPipe(workingLine, idx))

  if (pipePositions.length === 0) {
    return null
  }

  const leadingPipePresent = pipePositions[0] === 0
  const trailingPipePresent = pipePositions[pipePositions.length - 1] === workingLine.length - 1

  if (leadingPipePresent) {
    workingLine = workingLine.slice(1)
  }
  if (trailingPipePresent) {
    workingLine = workingLine.slice(0, -1)
  }

  const cells = parseRowCells(workingLine)
  if (cells.length < 2 && !(leadingPipePresent && trailingPipePresent && cells.length === 1)) {
    return null
  }

  return { blockquoteDepth: quoteLevel, cells }
}

function removeMarkdownTables(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const indicesToDrop = new Set<number>()
  let lineIdx = 1

  while (lineIdx < lines.length) {
    const delimiterRow = analyzeMarkdownLine(lines[lineIdx])
    const headerRow = analyzeMarkdownLine(lines[lineIdx - 1])

    if (
      !delimiterRow ||
      !headerRow ||
      !delimiterRow.cells.every(c => TABLE_DELIMITER_REGEX.test(c)) ||
      headerRow.cells.length !== delimiterRow.cells.length ||
      headerRow.blockquoteDepth !== delimiterRow.blockquoteDepth
    ) {
      lineIdx += 1
      continue
    }

    indicesToDrop.add(lineIdx - 1)
    indicesToDrop.add(lineIdx)

    let cursor = lineIdx + 1
    while (cursor < lines.length) {
      const bodyRow = analyzeMarkdownLine(lines[cursor])
      if (!bodyRow || bodyRow.blockquoteDepth !== delimiterRow.blockquoteDepth) {
        break
      }
      indicesToDrop.add(cursor)
      cursor += 1
    }

    lineIdx = cursor
  }

  return lines.filter((_, idx) => !indicesToDrop.has(idx)).join('\n')
}

function cleanSpeechLineBreaks(content: string): string {
  return content
    .replace(/\r\n?/g, '\n')
    .replace(/(\p{L})-\n(\p{L})/gu, '$1$2')
    .replace(PUNCTUATED_BREAK_REGEX, '$1$2 ')
    .replace(MULTI_NEWLINE_REGEX, '. ')
    .replace(SINGLE_LINE_BREAK_REGEX, ' ')
}

export function sanitizeTextForSpeech(inputText: string): string {
  return cleanSpeechLineBreaks(removeMarkdownTables(inputText))
    .replace(CODE_FENCE_REGEX, CODE_BLOCK_SUBSTITUTION)
    .replace(VERBOSE_THINKING_PREFIX_REGEX, ' ')
    .replace(MARKDOWN_LINK_PATTERN, '$1')
    .replace(INLINE_TICK_REGEX, '$1')
    .replace(HYPERLINK_REGEX, ' link ')
    .replace(EMOJI_GLYPHS_REGEX, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>#]/g, '')
    .replace(/^\s*[-+*]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

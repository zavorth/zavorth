/**
 * Zavorth Terminal ANSI SGR Decoder.
 * Decodes ANSI escape sequences into styled visual tokens for terminal rendering.
 */

export interface AnsiSegment {
  bold: boolean
  fg: AnsiColor | null
  text: string
}

export type AnsiColor =
  | 'black'
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'magenta'
  | 'cyan'
  | 'white'
  | 'bright-black'
  | 'bright-red'
  | 'bright-green'
  | 'bright-yellow'
  | 'bright-blue'
  | 'bright-magenta'
  | 'bright-cyan'
  | 'bright-white'

const COLOR_MAP_TABLE: Readonly<Record<number, AnsiColor>> = {
  30: 'black',
  31: 'red',
  32: 'green',
  33: 'yellow',
  34: 'blue',
  35: 'magenta',
  36: 'cyan',
  37: 'white',
  90: 'bright-black',
  91: 'bright-red',
  92: 'bright-green',
  93: 'bright-yellow',
  94: 'bright-blue',
  95: 'bright-magenta',
  96: 'bright-cyan',
  97: 'bright-white'
}

const COLOR_CLASS_MAP: Readonly<Record<AnsiColor, string>> = {
  black: 'text-zinc-700 dark:text-zinc-300',
  red: 'text-red-700 dark:text-red-300',
  green: 'text-emerald-700 dark:text-emerald-300',
  yellow: 'text-amber-700 dark:text-amber-300',
  blue: 'text-blue-700 dark:text-blue-300',
  magenta: 'text-fuchsia-700 dark:text-fuchsia-300',
  cyan: 'text-cyan-700 dark:text-cyan-300',
  white: 'text-zinc-600 dark:text-zinc-200',
  'bright-black': 'text-zinc-500 dark:text-zinc-400',
  'bright-red': 'text-rose-600 dark:text-rose-300',
  'bright-green': 'text-emerald-600 dark:text-emerald-200',
  'bright-yellow': 'text-amber-600 dark:text-amber-200',
  'bright-blue': 'text-sky-600 dark:text-sky-300',
  'bright-magenta': 'text-pink-600 dark:text-pink-300',
  'bright-cyan': 'text-teal-600 dark:text-teal-200',
  'bright-white': 'text-zinc-500 dark:text-zinc-100'
}

// Strip non-SGR sequences and non-printable escape commands
const SGR_MATCHER = /\x1b\[([\d;]*)([\x40-\x7e])/g
const NON_PRINTABLE_ESCAPE_FILTER = /\x1b[@-Z\\-_]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g

export function hasAnsiCodes(rawText: string): boolean {
  return /\x1b\[/.test(rawText)
}

export function ansiColorClass(tokenColor: AnsiColor): string {
  return COLOR_CLASS_MAP[tokenColor] ?? ''
}

export function parseAnsi(sourceText: string): AnsiSegment[] {
  if (!sourceText) {
    return []
  }

  const sanitized = sourceText.replace(NON_PRINTABLE_ESCAPE_FILTER, '')
  const tokens: AnsiSegment[] = []
  let offset = 0
  let isBold = false
  let currentFg: AnsiColor | null = null

  const appendToken = (content: string): void => {
    if (!content) return

    const previous = tokens[tokens.length - 1]
    if (previous && previous.bold === isBold && previous.fg === currentFg) {
      previous.text += content
      return
    }

    tokens.push({ bold: isBold, fg: currentFg, text: content })
  }

  SGR_MATCHER.lastIndex = 0
  let matchResult = SGR_MATCHER.exec(sanitized)

  while (matchResult !== null) {
    const matchIndex = matchResult.index
    if (matchIndex > offset) {
      appendToken(sanitized.slice(offset, matchIndex))
    }

    if (matchResult[2] === 'm') {
      const parameterCodes = matchResult[1]
        .split(';')
        .map(segment => (segment === '' ? 0 : Number(segment)))
        .filter(Number.isFinite)

      for (let idx = 0; idx < parameterCodes.length; idx += 1) {
        const code = parameterCodes[idx]

        if (code === 0) {
          isBold = false
          currentFg = null
        } else if (code === 1) {
          isBold = true
        } else if (code === 22) {
          isBold = false
        } else if (code === 39) {
          currentFg = null
        } else if (code in COLOR_MAP_TABLE) {
          currentFg = COLOR_MAP_TABLE[code]
        } else if (code === 38) {
          if (parameterCodes[idx + 1] === 5) {
            idx += 2
          } else if (parameterCodes[idx + 1] === 2) {
            idx += 4
          }
        }
      }
    }

    offset = SGR_MATCHER.lastIndex
    matchResult = SGR_MATCHER.exec(sanitized)
  }

  if (offset < sanitized.length) {
    appendToken(sanitized.slice(offset))
  }

  return tokens
}

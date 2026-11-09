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

const ANSI_COLOR_MAP: Record<number, AnsiColor> = {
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

// eslint-disable-next-line no-control-regex
const ANSI_CSI_PATTERN = /\x1b\[([\d;]*)([\x40-\x7e])/g
// eslint-disable-next-line no-control-regex
const NON_CSI_ESCAPE_PATTERN = /\x1b[@-Z\\-_]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g

export function parseAnsi(rawText: string): AnsiSegment[] {
  if (!rawText) {
    return []
  }

  const sanitized = rawText.replace(NON_CSI_ESCAPE_PATTERN, '')
  const parsedSegments: AnsiSegment[] = []
  let textIndex = 0
  let isBoldActive = false
  let activeFgColor: AnsiColor | null = null

  const emitSegment = (textChunk: string) => {
    if (!textChunk) {
      return
    }

    const previousSegment = parsedSegments.at(-1)
    if (
      previousSegment &&
      previousSegment.bold === isBoldActive &&
      previousSegment.fg === activeFgColor
    ) {
      previousSegment.text += textChunk
      return
    }

    parsedSegments.push({
      bold: isBoldActive,
      fg: activeFgColor,
      text: textChunk
    })
  }

  ANSI_CSI_PATTERN.lastIndex = 0
  let matchResult: RegExpExecArray | null

  while ((matchResult = ANSI_CSI_PATTERN.exec(sanitized)) !== null) {
    const matchStart = matchResult.index

    if (matchStart > textIndex) {
      emitSegment(sanitized.slice(textIndex, matchStart))
    }

    if (matchResult[2] === 'm') {
      const codeSequence = matchResult[1]
        .split(';')
        .map(token => (token === '' ? 0 : Number(token)))
        .filter(num => Number.isFinite(num))

      for (let i = 0; i < codeSequence.length; i++) {
        const currentCode = codeSequence[i]

        if (currentCode === 0) {
          isBoldActive = false
          activeFgColor = null
        } else if (currentCode === 1) {
          isBoldActive = true
        } else if (currentCode === 22) {
          isBoldActive = false
        } else if (currentCode === 39) {
          activeFgColor = null
        } else if (currentCode in ANSI_COLOR_MAP) {
          activeFgColor = ANSI_COLOR_MAP[currentCode]
        } else if (currentCode === 38) {
          if (codeSequence[i + 1] === 5) {
            i += 2
          } else if (codeSequence[i + 1] === 2) {
            i += 4
          }
        }
      }
    }

    textIndex = ANSI_CSI_PATTERN.lastIndex
  }

  if (textIndex < sanitized.length) {
    emitSegment(sanitized.slice(textIndex))
  }

  return parsedSegments
}

const TAILWIND_COLOR_CLASSES: Record<AnsiColor, string> = {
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

export function ansiColorClass(color: AnsiColor): string {
  return TAILWIND_COLOR_CLASSES[color]
}

export function hasAnsiCodes(content: string): boolean {
  // eslint-disable-next-line no-control-regex
  return /\x1b\[/.test(content)
}

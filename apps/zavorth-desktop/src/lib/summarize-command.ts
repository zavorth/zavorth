const NOISE_COMMAND_HEADS = new Set([
  'cd',
  'pushd',
  'popd',
  'export',
  'set',
  'unset',
  'source',
  '.',
  'true',
  'false',
  ':'
])

const FILTER_PIPE_HEADS = new Set(['head', 'tail', 'wc', 'sort', 'uniq'])

const extractBaseCommand = (head: string): string => head.split('/').pop() || head

function splitCompoundCommand(input: string): string[] {
  const parts: string[] = []
  let buffer = ''
  let activeQuote: '"' | "'" | null = null

  for (let idx = 0; idx < input.length; idx++) {
    const char = input[idx]!

    if (activeQuote) {
      buffer += char
      if (char === activeQuote && input[idx - 1] !== '\\') {
        activeQuote = null
      }
      continue
    }

    if (char === '"' || char === "'") {
      activeQuote = char
      buffer += char
      continue
    }

    const operator =
      input.startsWith('&&', idx) || input.startsWith('||', idx)
        ? input.slice(idx, idx + 2)
        : char === ';' || char === '\n'
          ? char
          : ''

    if (operator) {
      parts.push(buffer)
      buffer = ''
      idx += operator.length - 1
      continue
    }

    buffer += char
  }

  parts.push(buffer)
  return parts.map(part => stripTerminalPipes(part.trim())).filter(Boolean)
}

function parseTokens(segment: string): string[] {
  const words: string[] = []
  let currentWord = ''
  let quoteChar: '"' | "'" | null = null

  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i]!

    if (quoteChar) {
      currentWord += ch
      if (ch === quoteChar && segment[i - 1] !== '\\') {
        quoteChar = null
      }
      continue
    }

    if (ch === '"' || ch === "'") {
      quoteChar = ch
      currentWord += ch
      continue
    }

    if (/\s/.test(ch)) {
      if (currentWord) {
        words.push(currentWord)
        currentWord = ''
      }
      continue
    }

    currentWord += ch
  }

  if (currentWord) {
    words.push(currentWord)
  }

  return words
}

function resolveCommandHead(segment: string): string {
  const tokens = parseTokens(segment)
  let pos = 0

  while (pos < tokens.length && /^[A-Za-z_]\w*=/.test(tokens[pos]!)) {
    pos++
  }

  return extractBaseCommand(tokens[pos] ?? '')
}

function stripTerminalPipes(segment: string): string {
  const words = parseTokens(segment)
  const result: string[] = []

  for (let i = 0; i < words.length; i++) {
    const current = words[i]!
    if (current === '|' && FILTER_PIPE_HEADS.has(extractBaseCommand(words[i + 1] ?? ''))) {
      break
    }
    result.push(current)
  }

  return result.join(' ').trim()
}

function sanitizeSegmentPlumbing(segment: string): string {
  const words = parseTokens(segment)
  const output: string[] = []

  for (let i = 0; i < words.length; i++) {
    const word = words[i]!

    if (/^\d*(?:>>?|<)$/.test(word)) {
      i += 1
      continue
    }

    if (/^\d*(?:>&|<&)\d+$/.test(word) || /^\d*>&\d+$/.test(word)) {
      continue
    }

    output.push(word)
  }

  return output.join(' ').trim()
}

function isTelemetryEcho(segment: string): boolean {
  const words = parseTokens(segment)
  if (extractBaseCommand(words[0] ?? '') !== 'echo') {
    return false
  }

  const trailing = words.slice(1).join(' ')
  return /-{2,}|_exit=|(?:^|\s|=)\$[?{]|PIPESTATUS/.test(trailing)
}

export function summarizeShellCommand(commandString: string): string {
  const cleanSource = (commandString ?? '').trim()
  if (!cleanSource) {
    return ''
  }

  const statementSegments = splitCompoundCommand(cleanSource)
  if (statementSegments.length <= 1) {
    return sanitizeSegmentPlumbing(cleanSource) || cleanSource
  }

  const meaningfulCommands = statementSegments
    .map(sanitizeSegmentPlumbing)
    .filter(segment => {
      const head = resolveCommandHead(segment)
      return segment && !NOISE_COMMAND_HEADS.has(head) && !isTelemetryEcho(segment)
    })

  if (meaningfulCommands.length === 0) {
    return cleanSource
  }

  if (meaningfulCommands.length === 1) {
    return meaningfulCommands[0]!
  }

  const remaining = meaningfulCommands.length - 1
  return `${meaningfulCommands[0]} + ${remaining} ${remaining === 1 ? 'command' : 'commands'}`
}

const PASSIVE_SHELL_COMMANDS = new Set<string>([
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

const TRUNCATION_FILTER_UTILITIES = new Set<string>([
  'head',
  'tail',
  'wc',
  'sort',
  'uniq'
])

const extractTerminalCommand = (pathOrName: string): string =>
  pathOrName.split('/').pop() || pathOrName

function tokenizeCompoundPipeline(sourceCommand: string): string[] {
  const accumulatedSegments: string[] = []
  let segmentBuffer = ''
  let enclosingQuote: '"' | "'" | null = null

  for (let index = 0; index < sourceCommand.length; index += 1) {
    const character = sourceCommand[index]!

    if (enclosingQuote) {
      segmentBuffer += character
      if (character === enclosingQuote && sourceCommand[index - 1] !== '\\') {
        enclosingQuote = null
      }
      continue
    }

    if (character === '"' || character === "'") {
      enclosingQuote = character
      segmentBuffer += character
      continue
    }

    const operatorToken =
      sourceCommand.startsWith('&&', index) || sourceCommand.startsWith('||', index)
        ? sourceCommand.slice(index, index + 2)
        : character === ';' || character === '\n'
          ? character
          : ''

    if (operatorToken) {
      accumulatedSegments.push(segmentBuffer)
      segmentBuffer = ''
      index += operatorToken.length - 1
      continue
    }

    segmentBuffer += character
  }

  accumulatedSegments.push(segmentBuffer)

  return accumulatedSegments
    .map(seg => removeExtraneousPipeTail(seg.trim()))
    .filter(Boolean)
}

function parsePositionalWords(commandSegment: string): string[] {
  const wordsCollection: string[] = []
  let tokenBuffer = ''
  let quoteState: '"' | "'" | null = null

  for (let index = 0; index < commandSegment.length; index += 1) {
    const char = commandSegment[index]!

    if (quoteState) {
      tokenBuffer += char
      if (char === quoteState && commandSegment[index - 1] !== '\\') {
        quoteState = null
      }
      continue
    }

    if (char === '"' || char === "'") {
      quoteState = char
      tokenBuffer += char
      continue
    }

    if (/\s/.test(char)) {
      if (tokenBuffer) {
        wordsCollection.push(tokenBuffer)
        tokenBuffer = ''
      }
      continue
    }

    tokenBuffer += char
  }

  if (tokenBuffer) {
    wordsCollection.push(tokenBuffer)
  }

  return wordsCollection
}

function extractCommandHead(commandSegment: string): string {
  const tokens = parsePositionalWords(commandSegment)
  let cursor = 0

  while (cursor < tokens.length && /^[A-Za-z_]\w*=/.test(tokens[cursor]!)) {
    cursor += 1
  }

  return extractTerminalCommand(tokens[cursor] ?? '')
}

function removeExtraneousPipeTail(commandSegment: string): string {
  const tokens = parsePositionalWords(commandSegment)
  const sanitizedTokens: string[] = []

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!

    if (token === '|' && TRUNCATION_FILTER_UTILITIES.has(extractTerminalCommand(tokens[index + 1] ?? ''))) {
      break
    }

    sanitizedTokens.push(token)
  }

  return sanitizedTokens.join(' ').trim()
}

function sanitizeRedirections(commandSegment: string): string {
  const tokens = parsePositionalWords(commandSegment)
  const cleanedTokens: string[] = []

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!

    if (/^\d*(?:>>?|<)$/.test(token)) {
      index += 1
      continue
    }

    if (/^\d*(?:>&|<&)\d+$/.test(token) || /^\d*>&\d+$/.test(token)) {
      continue
    }

    cleanedTokens.push(token)
  }

  return cleanedTokens.join(' ').trim()
}

function isHarnessSentinelEcho(commandSegment: string): boolean {
  const tokens = parsePositionalWords(commandSegment)

  if (extractTerminalCommand(tokens[0] ?? '') !== 'echo') {
    return false
  }

  const trailingArguments = tokens.slice(1).join(' ')
  return /-{2,}|_exit=|(?:^|\s|=)\$[?{]|PIPESTATUS/.test(trailingArguments)
}

export function summarizeShellCommand(rawCommandString: string): string {
  const trimmedOriginal = (rawCommandString ?? '').trim()

  if (!trimmedOriginal) {
    return ''
  }

  const parsedSegments = tokenizeCompoundPipeline(trimmedOriginal)

  if (parsedSegments.length <= 1) {
    return sanitizeRedirections(trimmedOriginal) || trimmedOriginal
  }

  const substantiveCommands = parsedSegments
    .map(sanitizeRedirections)
    .filter(segment => {
      const head = extractCommandHead(segment)
      return segment && !PASSIVE_SHELL_COMMANDS.has(head) && !isHarnessSentinelEcho(segment)
    })

  if (substantiveCommands.length === 0) {
    return trimmedOriginal
  }

  if (substantiveCommands.length === 1) {
    return substantiveCommands[0]!
  }

  const remainingCount = substantiveCommands.length - 1
  const pluralSuffix = remainingCount === 1 ? 'command' : 'commands'

  return `${substantiveCommands[0]} + ${remainingCount} ${pluralSuffix}`
}

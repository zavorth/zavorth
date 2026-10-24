import { isServerShape, normalizeEntry } from '@/lib/mcp-servers'

export interface McpImportEntry {
  config: Record<string, unknown>
  name: string
}

const isNonArrayObject = (val: unknown): val is Record<string, unknown> =>
  Boolean(val) && typeof val === 'object' && !Array.isArray(val)

const HTTP_URL_PATTERN = /^https?:\/\/\S+$/i

function extractHostnameBrand(urlString: string): string {
  try {
    const domainLabels = new URL(urlString).hostname.split('.').filter(Boolean)

    while (domainLabels.length > 1 && ['api', 'mcp', 'www'].includes(domainLabels[0])) {
      domainLabels.shift()
    }

    return domainLabels[0] || 'server'
  } catch {
    return 'server'
  }
}

function cleanServerIdentifier(rawName: string): string {
  const stripped = rawName
    .replace(/\.(cjs|js|mjs|py|ts)$/i, '')
    .replace(/^(mcp-server-|server-|mcp-)/, '')
    .replace(/(-mcp-server|-mcp|-server)$/, '')

  return stripped || rawName
}

function extractPackageName(packageSpec: string): string {
  let cleaned = packageSpec.split('==')[0]
  const atPos = cleaned.lastIndexOf('@')

  if (atPos > 0) {
    cleaned = cleaned.slice(0, atPos)
  }

  return cleanServerIdentifier(cleaned.split('/').pop() ?? cleaned)
}

function tokenizeShellArguments(commandLine: string): string[] | null {
  const tokens: string[] = []
  let buffer = ''
  let hadQuote = false
  let activeQuoteChar: '"' | "'" | null = null

  for (let i = 0; i < commandLine.length; i += 1) {
    const char = commandLine[i]

    if (activeQuoteChar) {
      if (char === activeQuoteChar) {
        activeQuoteChar = null
      } else if (char === '\\' && activeQuoteChar === '"' && i + 1 < commandLine.length) {
        buffer += commandLine[++i]
      } else {
        buffer += char
      }
    } else if (char === '"' || char === "'") {
      activeQuoteChar = char
      hadQuote = true
    } else if (/\s/.test(char)) {
      if (buffer || hadQuote) {
        tokens.push(buffer)
        buffer = ''
        hadQuote = false
      }
    } else {
      buffer += char
    }
  }

  if (activeQuoteChar) {
    return null
  }

  if (buffer || hadQuote) {
    tokens.push(buffer)
  }

  return tokens
}

const SUPPORTED_STDIO_RUNNERS = new Set(['bunx', 'docker', 'node', 'npx', 'uvx'])

const DOCKER_ARG_VALUE_FLAGS = new Set([
  '--entrypoint',
  '--env',
  '--label',
  '--mount',
  '--name',
  '--network',
  '--platform',
  '--publish',
  '--pull',
  '--user',
  '--volume',
  '--workdir',
  '-e',
  '-l',
  '-p',
  '-u',
  '-v',
  '-w'
])

function inferExecutableServerName(command: string, args: string[]): string {
  if (command === 'docker') {
    let index = args[0] === 'run' ? 1 : 0

    while (index < args.length) {
      const currentArg = args[index]

      if (currentArg.startsWith('-')) {
        if (DOCKER_ARG_VALUE_FLAGS.has(currentArg)) {
          index += 1
        }
        index += 1
        continue
      }

      return cleanServerIdentifier((currentArg.split('/').pop() ?? currentArg).split(':')[0])
    }

    return 'docker'
  }

  if (command === 'node') {
    const mainScript = args.find(a => !a.startsWith('-'))
    return mainScript ? cleanServerIdentifier(mainScript.split(/[/\\]/).pop() ?? mainScript) : 'node'
  }

  for (let idx = 0; idx < args.length; idx += 1) {
    const arg = args[idx]

    if (arg.startsWith('-')) {
      if (arg === '--from' || arg === '--package' || arg === '-p') {
        idx += 1
      }
      continue
    }

    return extractPackageName(arg)
  }

  return command
}

function parseCliInvocation(tokens: string[]): McpImportEntry | null {
  const binary = tokens[0]

  if (!SUPPORTED_STDIO_RUNNERS.has(binary)) {
    return null
  }

  return {
    config: { args: tokens.slice(1), command: binary },
    name: inferExecutableServerName(binary, tokens.slice(1))
  }
}

function parseClaudeMcpAddCommand(tokens: string[]): McpImportEntry | null {
  let serverName: string | null = null
  let transportMode: string | null = null
  let commandTail: string[] | null = null
  const envVars: Record<string, string> = {}
  const requestHeaders: Record<string, string> = {}

  for (let i = 3; i < tokens.length; i += 1) {
    const token = tokens[i]

    if (token === '--') {
      commandTail = tokens.slice(i + 1)
      break
    }

    if (token === '--transport' || token === '-t') {
      transportMode = tokens[++i] ?? null
      continue
    }

    if (token === '--env' || token === '-e') {
      const assignment = tokens[++i] ?? ''
      const eqIdx = assignment.indexOf('=')
      if (eqIdx > 0) {
        envVars[assignment.slice(0, eqIdx)] = assignment.slice(eqIdx + 1)
      }
      continue
    }

    if (token === '--header' || token === '-H') {
      const headerItem = tokens[++i] ?? ''
      const colonIdx = headerItem.indexOf(':')
      if (colonIdx > 0) {
        requestHeaders[headerItem.slice(0, colonIdx).trim()] = headerItem.slice(colonIdx + 1).trim()
      }
      continue
    }

    if (token === '--scope' || token === '-s') {
      i += 1
      continue
    }

    if (token.startsWith('-')) {
      continue
    }

    if (!serverName) {
      serverName = token
      continue
    }

    commandTail = tokens.slice(i)
    break
  }

  if (!serverName || !commandTail || commandTail.length === 0) {
    return null
  }

  if (commandTail.length === 1 && HTTP_URL_PATTERN.test(commandTail[0])) {
    const configObj: Record<string, unknown> = { url: commandTail[0] }

    if (transportMode) {
      configObj.transport = transportMode
    }

    if (Object.keys(requestHeaders).length > 0) {
      configObj.headers = requestHeaders
    }

    return { config: configObj, name: serverName }
  }

  const configObj: Record<string, unknown> = {
    args: commandTail.slice(1),
    command: commandTail[0]
  }

  if (Object.keys(envVars).length > 0) {
    configObj.env = envVars
  }

  return { config: configObj, name: serverName }
}

function parseCursorDeeplink(rawText: string): McpImportEntry[] | null {
  const match = /^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?(.+)$/i.exec(rawText)
  if (!match) {
    return null
  }

  const queryParams = new URLSearchParams(match[1])
  const nameParam = queryParams.get('name')
  const base64Config = queryParams.get('config')

  if (!nameParam || !base64Config) {
    return null
  }

  try {
    const parsed = JSON.parse(atob(base64Config)) as unknown
    if (!isNonArrayObject(parsed) || !isServerShape(parsed)) {
      return null
    }

    return [{ config: normalizeEntry(parsed), name: nameParam }]
  } catch {
    return null
  }
}

function deriveNameFromConfig(config: Record<string, unknown>): string {
  if (typeof config.url === 'string') {
    return extractHostnameBrand(config.url)
  }

  if (typeof config.command === 'string') {
    const argList = Array.isArray(config.args) ? config.args.filter((a): a is string => typeof a === 'string') : []
    return inferExecutableServerName(config.command, argList)
  }

  return 'server'
}

function parseJsonManifest(text: string): McpImportEntry[] | null {
  let parsedPayload: unknown

  try {
    parsedPayload = JSON.parse(text)
  } catch {
    return null
  }

  if (!isNonArrayObject(parsedPayload)) {
    return null
  }

  if (isServerShape(parsedPayload)) {
    const norm = normalizeEntry(parsedPayload)
    return [{ config: norm, name: deriveNameFromConfig(norm) }]
  }

  const wrappedServers = parsedPayload.mcpServers ?? parsedPayload.mcp_servers
  const serverMap = isNonArrayObject(wrappedServers) ? wrappedServers : parsedPayload
  const entries = Object.entries(serverMap)

  if (entries.length === 0) {
    return null
  }

  const output: McpImportEntry[] = []

  for (const [name, entry] of entries) {
    if (!isNonArrayObject(entry) || !isServerShape(entry)) {
      return null
    }

    output.push({ config: normalizeEntry(entry), name })
  }

  return output
}

function parseIndividualCommandLine(line: string): McpImportEntry[] | null {
  if (HTTP_URL_PATTERN.test(line)) {
    return [{ config: { url: line }, name: extractHostnameBrand(line) }]
  }

  const tokens = tokenizeShellArguments(line)
  if (!tokens || tokens.length === 0) {
    return null
  }

  if (tokens[0] === 'claude' && tokens[1] === 'mcp' && tokens[2] === 'add') {
    const claudeEntry = parseClaudeMcpAddCommand(tokens)
    return claudeEntry ? [claudeEntry] : null
  }

  const runnerEntry = parseCliInvocation(tokens)
  return runnerEntry ? [runnerEntry] : null
}

export function parseMcpImport(rawInput: string): McpImportEntry[] | null {
  const sanitized = rawInput.trim()
  if (!sanitized) {
    return null
  }

  const deeplinkEntries = parseCursorDeeplink(sanitized)
  if (deeplinkEntries) {
    return deeplinkEntries
  }

  const jsonEntries = parseJsonManifest(sanitized)
  if (jsonEntries) {
    return jsonEntries
  }

  const foldedLines = sanitized.replace(/\\\r?\n/g, ' ')
  const aggregatedResults: McpImportEntry[] = []

  for (const rawLine of foldedLines.split('\n')) {
    const cleanLine = rawLine.trim()
    if (!cleanLine) {
      continue
    }

    const matched = parseIndividualCommandLine(cleanLine)
    if (matched) {
      aggregatedResults.push(...matched)
    }
  }

  return aggregatedResults.length > 0 ? aggregatedResults : null
}

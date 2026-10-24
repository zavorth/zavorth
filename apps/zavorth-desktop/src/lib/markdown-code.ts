import { normalize } from '@/lib/text'

const LANGUAGE_IDENTIFIER_PATTERN = /^[a-z0-9][a-z0-9+#-]*$/i

const NON_SYNTAX_FENCE_IDENTIFIERS = new Set<string>([
  '',
  'text',
  'plain',
  'plaintext',
  'md',
  'markdown'
])

const RECOGNIZED_CODE_LANGUAGES = new Set<string>([
  'bash',
  'c',
  'cpp',
  'css',
  'diff',
  'go',
  'html',
  'java',
  'javascript',
  'js',
  'json',
  'jsx',
  'markdown',
  'md',
  'php',
  'python',
  'py',
  'ruby',
  'rust',
  'rs',
  'sh',
  'sql',
  'swift',
  'tsx',
  'ts',
  'typescript',
  'xml',
  'yaml',
  'yml'
])

interface SyntacticSignalProfile {
  bulletItemCount: number
  syntacticKeywordCount: number
  containsMarkdownDecorators: boolean
  proseLineCount: number
  sanitizedBody: string
  urlLineCount: number
}

export function sanitizeLanguageTag(tag: string): string {
  const cleanTag = tag.trim()
  const primaryToken = cleanTag.split(/\s/, 1)[0] || ''

  if (LANGUAGE_IDENTIFIER_PATTERN.test(primaryToken) && primaryToken.length <= 16) {
    return primaryToken.toLowerCase()
  }
  return ''
}

const LANGUAGE_TO_GLYPH_MAP: Record<string, string> = {
  bash: 'terminal',
  cmd: 'terminal',
  console: 'terminal',
  fish: 'terminal',
  powershell: 'terminal',
  ps1: 'terminal',
  sh: 'terminal',
  shell: 'terminal',
  zsh: 'terminal',

  md: 'markdown',
  markdown: 'markdown',

  json: 'json',
  json5: 'json',

  ini: 'settings-gear',
  toml: 'settings-gear',
  yaml: 'settings-gear',
  yml: 'settings-gear',
  dotenv: 'settings-gear',
  env: 'settings-gear',

  graphql: 'database',
  gql: 'database',
  mysql: 'database',
  postgres: 'database',
  postgresql: 'database',
  sql: 'database',
  sqlite: 'database',

  diff: 'diff',
  patch: 'diff',

  css: 'symbol-color',
  less: 'symbol-color',
  sass: 'symbol-color',
  scss: 'symbol-color',
  svg: 'symbol-color',

  regex: 'regex',
  regexp: 'regex',

  curl: 'globe',
  http: 'globe',

  docker: 'package',
  dockerfile: 'package',

  mermaid: 'graph'
}

export function codiconForLanguage(language: string | undefined): string {
  const normalized = sanitizeLanguageTag(language || '')
  return LANGUAGE_TO_GLYPH_MAP[normalized] || 'code'
}

const EXTENSION_TO_LANGUAGE_MAP: Record<string, string> = {
  bash: 'bash',
  cfg: 'ini',
  conf: 'ini',
  css: 'css',
  dockerfile: 'dockerfile',
  env: 'env',
  gql: 'graphql',
  graphql: 'graphql',
  ini: 'ini',
  json: 'json',
  json5: 'json',
  less: 'less',
  markdown: 'markdown',
  md: 'markdown',
  mdx: 'markdown',
  mmd: 'mermaid',
  ps1: 'powershell',
  psql: 'sql',
  sass: 'sass',
  scss: 'scss',
  sh: 'bash',
  sql: 'sql',
  svg: 'svg',
  toml: 'toml',
  yaml: 'yaml',
  yml: 'yml',
  zsh: 'zsh'
}

function extractExtensionToken(filePath: string | undefined): string {
  const normalizedPath = (filePath || '').replace(/\\/g, '/')
  const baseName = normalize(normalizedPath.split('/').pop())
  const lastDot = baseName.lastIndexOf('.')

  return lastDot > 0 ? baseName.slice(lastDot + 1) : baseName
}

export function codiconForFilename(path: string | undefined): string {
  const extensionToken = extractExtensionToken(path)
  const mappedLanguage = EXTENSION_TO_LANGUAGE_MAP[extensionToken] || extensionToken
  return codiconForLanguage(mappedLanguage)
}

const EXTENSION_TO_SHIKI_MAP: Record<string, string> = {
  astro: 'astro',
  bash: 'bash',
  c: 'c',
  cc: 'cpp',
  cjs: 'javascript',
  clj: 'clojure',
  cpp: 'cpp',
  cs: 'csharp',
  css: 'css',
  cxx: 'cpp',
  dart: 'dart',
  dockerfile: 'docker',
  ex: 'elixir',
  exs: 'elixir',
  fish: 'fish',
  go: 'go',
  gql: 'graphql',
  graphql: 'graphql',
  h: 'c',
  hpp: 'cpp',
  hs: 'haskell',
  htm: 'html',
  html: 'html',
  ini: 'ini',
  java: 'java',
  jl: 'julia',
  js: 'javascript',
  json: 'json',
  json5: 'json5',
  jsonc: 'jsonc',
  jsx: 'jsx',
  kt: 'kotlin',
  kts: 'kotlin',
  less: 'less',
  lua: 'lua',
  makefile: 'make',
  markdown: 'markdown',
  md: 'markdown',
  mdx: 'mdx',
  mjs: 'javascript',
  ml: 'ocaml',
  mts: 'typescript',
  nix: 'nix',
  php: 'php',
  pl: 'perl',
  proto: 'proto',
  ps1: 'powershell',
  py: 'python',
  pyi: 'python',
  r: 'r',
  rb: 'ruby',
  rs: 'rust',
  sass: 'sass',
  scala: 'scala',
  scss: 'scss',
  sh: 'bash',
  sql: 'sql',
  svelte: 'svelte',
  swift: 'swift',
  tf: 'terraform',
  toml: 'toml',
  ts: 'typescript',
  tsx: 'tsx',
  vue: 'vue',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  zig: 'zig',
  zsh: 'bash'
}

export function shikiLanguageForFilename(path: string | undefined): string {
  return EXTENSION_TO_SHIKI_MAP[extractExtensionToken(path)] || ''
}

function countProseLines(content: string): number {
  return content.split('\n').filter(line => {
    const trimmed = line.trim()
    return Boolean(trimmed) && /^[A-Za-z0-9"'`*-]/.test(trimmed)
  }).length
}

const PROGRAMMING_CONSTRUCT_PATTERNS = [
  /(^|\s)(const|let|var|function|class|import|export|return|if|for|while|switch)\b/gim,
  /=>|==|===|!=|!==|\{|\}|;|<\/?[a-z][^>]*>/gi,
  /^\s*(#include|SELECT|INSERT|UPDATE|DELETE|CREATE|DROP)\b/gim
]

function countProgrammingConstructs(content: string): number {
  return PROGRAMMING_CONSTRUCT_PATTERNS.reduce(
    (accumulated, pattern) => accumulated + (content.match(pattern)?.length ?? 0),
    0
  )
}

function analyzeSyntacticSignals(body: string): SyntacticSignalProfile {
  const sanitized = body.trim()
  const boldMatches = sanitized.match(/\*\*[^*]+\*\*/g) || []
  const inlineCodeMatches = sanitized.match(/`[^`\n]+`/g) || []

  return {
    bulletItemCount: (sanitized.match(/^\s*[-*]\s+\S+/gm) || []).length,
    syntacticKeywordCount: countProgrammingConstructs(sanitized),
    containsMarkdownDecorators: boldMatches.length + inlineCodeMatches.length > 0,
    proseLineCount: countProseLines(sanitized),
    sanitizedBody: sanitized,
    urlLineCount: (sanitized.match(/^\s*https?:\/\/\S+\s*$/gim) || []).length
  }
}

const SENTENCE_TERMINATOR_PATTERN = /[.!?](?:\s|$)/
const CONFIGURATION_ASSIGNMENT_PATTERN = /^[A-Za-z0-9_][\w.-]*\s*[:=]\s*\S/
const CONFIGURATION_KEY_PATTERN = /^[A-Za-z0-9_][\w.-]*$/

function isDirectiveOrConfigStatement(line: string): boolean {
  const trimmedLine = line.trim()

  if (CONFIGURATION_ASSIGNMENT_PATTERN.test(trimmedLine)) {
    return true
  }

  const tokens = trimmedLine.split(/\s+/)
  return tokens.length >= 2 && tokens.length <= 3 && CONFIGURATION_KEY_PATTERN.test(tokens[0])
}

export function isLikelyStructuredText(body: string): boolean {
  const substantiveLines = body.split('\n').filter(line => line.trim().length > 0)

  if (substantiveLines.length < 2) {
    return false
  }

  if (substantiveLines.some(line => /^\s+\S/.test(line))) {
    return true
  }

  if (substantiveLines.some(line => SENTENCE_TERMINATOR_PATTERN.test(line.trim()))) {
    return false
  }

  const recognizedConfigLines = substantiveLines.filter(isDirectiveOrConfigStatement).length
  return recognizedConfigLines >= Math.max(2, Math.ceil(substantiveLines.length * 0.6))
}

export function isLikelyProseFence(fenceInfo: string, body: string): boolean {
  const trimmedInfo = fenceInfo.trim()
  const lowercasedInfo = trimmedInfo.toLowerCase()
  const primaryLanguage = sanitizeLanguageTag(fenceInfo)
  const headerToken = trimmedInfo.split(/\s+/, 1)[0] || ''
  const hasSubsequentTokens = Boolean(trimmedInfo) && trimmedInfo !== headerToken

  if (/^[-*+]\s/.test(lowercasedInfo) || /^https?:\/\//.test(lowercasedInfo)) {
    return true
  }

  const profile = analyzeSyntacticSignals(body)

  if (!profile.sanitizedBody) {
    return false
  }

  if (
    hasSubsequentTokens &&
    profile.syntacticKeywordCount <= 2 &&
    (profile.proseLineCount >= 2 || profile.bulletItemCount >= 1 || profile.urlLineCount >= 1)
  ) {
    return true
  }

  if (!NON_SYNTAX_FENCE_IDENTIFIERS.has(primaryLanguage)) {
    return false
  }

  if (isLikelyStructuredText(body)) {
    return false
  }

  return (
    (profile.bulletItemCount >= 2 && profile.containsMarkdownDecorators && profile.syntacticKeywordCount <= 2) ||
    (profile.proseLineCount >= 3 && profile.syntacticKeywordCount === 0)
  )
}

export function isLikelyProseCodeBlock(
  languageDescriptor: string | undefined,
  codeSnippet: string | undefined
): boolean {
  const cleanLanguage = sanitizeLanguageTag(languageDescriptor || '')
  const profile = analyzeSyntacticSignals(codeSnippet || '')

  if (!profile.sanitizedBody || profile.syntacticKeywordCount >= 3) {
    return false
  }

  if (profile.bulletItemCount >= 1 && (profile.containsMarkdownDecorators || profile.proseLineCount >= 2)) {
    return true
  }

  if (isLikelyStructuredText(codeSnippet || '')) {
    return false
  }

  if (NON_SYNTAX_FENCE_IDENTIFIERS.has(cleanLanguage)) {
    return profile.proseLineCount >= 3 && profile.syntacticKeywordCount === 0
  }

  return (
    !RECOGNIZED_CODE_LANGUAGES.has(cleanLanguage) &&
    profile.proseLineCount >= 2 &&
    profile.syntacticKeywordCount <= 1
  )
}

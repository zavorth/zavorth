import { normalize } from '@/lib/text'

const VALID_LANGUAGE_IDENTIFIER_PATTERN = /^[a-z0-9][a-z0-9+#-]*$/i
const NON_CODE_LANGUAGE_TOKENS = new Set(['', 'text', 'plain', 'plaintext', 'md', 'markdown'])

const STANDARD_PROGRAMMING_LANGUAGES = new Set([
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

interface CodeStructureSignals {
  bulletLines: number
  codeSignals: number
  hasMarkdown: boolean
  proseLines: number
  trimmed: string
  urlLines: number
}

export function sanitizeLanguageTag(tagInput: string): string {
  const trimmed = tagInput.trim()
  const initialWord = trimmed.split(/\s/, 1)[0] || ''

  return VALID_LANGUAGE_IDENTIFIER_PATTERN.test(initialWord) && initialWord.length <= 16
    ? initialWord.toLowerCase()
    : ''
}

const CODICON_BY_LANGUAGE_MAP: Record<string, string> = {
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
  return CODICON_BY_LANGUAGE_MAP[sanitizeLanguageTag(language || '')] || 'code'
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

function extractFileExtensionToken(filePath: string | undefined): string {
  const normalizedPath = normalize((filePath || '').replace(/\\/g, '/').split('/').pop())
  const lastDotPos = normalizedPath.lastIndexOf('.')
  return lastDotPos > 0 ? normalizedPath.slice(lastDotPos + 1) : normalizedPath
}

export function codiconForFilename(path: string | undefined): string {
  const ext = extractFileExtensionToken(path)
  const lang = EXTENSION_TO_LANGUAGE_MAP[ext] || ext
  return codiconForLanguage(lang)
}

const SHIKI_SYNTAX_LANGUAGE_MAP: Record<string, string> = {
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
  return SHIKI_SYNTAX_LANGUAGE_MAP[extractFileExtensionToken(path)] || ''
}

function countProseLines(bodyText: string): number {
  return bodyText.split('\n').filter(line => {
    const trimmedLine = line.trim()
    return Boolean(trimmedLine) && /^[A-Za-z0-9"'`*-]/.test(trimmedLine)
  }).length
}

const SYNTACTIC_CODE_PATTERNS = [
  /(^|\s)(const|let|var|function|class|import|export|return|if|for|while|switch)\b/gim,
  /=>|==|===|!=|!==|\{|\}|;|<\/?[a-z][^>]*>/gi,
  /^\s*(#include|SELECT|INSERT|UPDATE|DELETE|CREATE|DROP)\b/gim
]

function computeCodeSignals(content: string): CodeStructureSignals {
  const trimmed = content.trim()
  const markdownTokensCount =
    (trimmed.match(/\*\*[^*]+\*\*/g) || []).length + (trimmed.match(/`[^`\n]+`/g) || []).length

  let totalCodeTokens = 0
  for (const pattern of SYNTACTIC_CODE_PATTERNS) {
    totalCodeTokens += trimmed.match(pattern)?.length ?? 0
  }

  return {
    bulletLines: (trimmed.match(/^\s*[-*]\s+\S+/gm) || []).length,
    codeSignals: totalCodeTokens,
    hasMarkdown: markdownTokensCount > 0,
    proseLines: countProseLines(trimmed),
    trimmed,
    urlLines: (trimmed.match(/^\s*https?:\/\/\S+\s*$/gim) || []).length
  }
}

const SENTENCE_END_PATTERN = /[.!?](?:\s|$)/
const CONFIG_KEY_VAL_PATTERN = /^[A-Za-z0-9_][\w.-]*\s*[:=]\s*\S/
const BARE_CONFIG_KEY_PATTERN = /^[A-Za-z0-9_][\w.-]*$/

function isDirectiveConfigLine(textLine: string): boolean {
  const line = textLine.trim()
  if (CONFIG_KEY_VAL_PATTERN.test(line)) {
    return true
  }

  const parts = line.split(/\s+/)
  return parts.length >= 2 && parts.length <= 3 && BARE_CONFIG_KEY_PATTERN.test(parts[0])
}

export function isLikelyStructuredText(content: string): boolean {
  const nonBlankLines = content.split('\n').filter(l => l.trim())
  if (nonBlankLines.length < 2) {
    return false
  }

  if (nonBlankLines.some(line => /^\s+\S/.test(line))) {
    return true
  }

  if (nonBlankLines.some(line => SENTENCE_END_PATTERN.test(line.trim()))) {
    return false
  }

  const detectedConfigDirectives = nonBlankLines.filter(line => isDirectiveConfigLine(line)).length
  return detectedConfigDirectives >= Math.max(2, Math.ceil(nonBlankLines.length * 0.6))
}

export function isLikelyProseFence(fenceInfo: string, fenceBody: string): boolean {
  const trimmedInfo = fenceInfo.trim()
  const lowerInfo = trimmedInfo.toLowerCase()
  const cleanedLang = sanitizeLanguageTag(fenceInfo)
  const initialWord = trimmedInfo.split(/\s+/, 1)[0] || ''
  const hasExtraInfo = Boolean(trimmedInfo) && trimmedInfo !== initialWord

  if (/^[-*+]\s/.test(lowerInfo) || /^https?:\/\//.test(lowerInfo)) {
    return true
  }

  const signals = computeCodeSignals(fenceBody)
  if (!signals.trimmed) {
    return false
  }

  if (
    hasExtraInfo &&
    signals.codeSignals <= 2 &&
    (signals.proseLines >= 2 || signals.bulletLines >= 1 || signals.urlLines >= 1)
  ) {
    return true
  }

  if (!NON_CODE_LANGUAGE_TOKENS.has(cleanedLang)) {
    return false
  }

  if (isLikelyStructuredText(fenceBody)) {
    return false
  }

  return (
    (signals.bulletLines >= 2 && signals.hasMarkdown && signals.codeSignals <= 2) ||
    (signals.proseLines >= 3 && signals.codeSignals === 0)
  )
}

export function isLikelyProseCodeBlock(
  languageIdentifier: string | undefined,
  codeText: string | undefined
): boolean {
  const langTag = sanitizeLanguageTag(languageIdentifier || '')
  const signals = computeCodeSignals(codeText || '')

  if (!signals.trimmed || signals.codeSignals >= 3) {
    return false
  }

  if (signals.bulletLines >= 1 && (signals.hasMarkdown || signals.proseLines >= 2)) {
    return true
  }

  if (isLikelyStructuredText(codeText || '')) {
    return false
  }

  if (NON_CODE_LANGUAGE_TOKENS.has(langTag)) {
    return signals.proseLines >= 3 && signals.codeSignals === 0
  }

  return !STANDARD_PROGRAMMING_LANGUAGES.has(langTag) && signals.proseLines >= 2 && signals.codeSignals <= 1
}

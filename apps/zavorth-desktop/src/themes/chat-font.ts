import { atom } from 'nanostores'

export const CHAT_FONT_SUGGESTIONS = [
  'OpenDyslexic',
  'Atkinson Hyperlegible',
  'Lexend',
  'Inter',
  'IBM Plex Sans',
  'Source Sans 3',
  'Noto Sans',
  'Segoe UI',
  'SF Pro Text'
] as const

export const $chatFontFamily = atom<string>('')

export function normalizeChatFontFamily(value: unknown): string {
  if (typeof value !== 'string') {
    return ''
  }
  return value.trim()
}

function escapeAndQuoteFont(family: string): string {
  const sanitized = family.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
  return `'${sanitized}'`
}

export function resolveChatFontFamily(value: unknown, themeFontSans: string): string {
  const chosenFont = normalizeChatFontFamily(value)

  if (!chosenFont) {
    return themeFontSans
  }

  const isMultiOrQuoted = chosenFont.includes(',') || /['"]/.test(chosenFont)
  const formattedFont = isMultiOrQuoted ? chosenFont : escapeAndQuoteFont(chosenFont)

  return `${formattedFont}, ${themeFontSans}`
}

export function setChatFontFamilyFromConfig(value: unknown): void {
  $chatFontFamily.set(normalizeChatFontFamily(value))
}

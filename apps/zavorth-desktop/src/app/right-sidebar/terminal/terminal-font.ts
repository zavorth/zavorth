import { atom } from 'nanostores'

export const DEFAULT_TERMINAL_FONT_FAMILY =
  "'JetBrains Mono', 'Cascadia Code', 'SF Mono', Menlo, Consolas, monospace"

export const TERMINAL_FONT_SUGGESTIONS = [
  'MesloLGS NF',
  'JetBrainsMono Nerd Font',
  'CaskaydiaCove Nerd Font',
  'FiraCode Nerd Font',
  'Hack Nerd Font',
  'SauceCodePro Nerd Font',
  'JetBrains Mono',
  'SF Mono',
  'Menlo',
  'Cascadia Code'
] as const

export const $terminalFontFamily = atom('')

export function normalizeTerminalFontFamily(inputValue: unknown): string {
  return typeof inputValue === 'string' ? inputValue.trim() : ''
}

function quoteFontFamilyString(familyValue: string): string {
  return `'${familyValue.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

export function resolveTerminalFontFamily(inputValue: unknown): string {
  const normalizedFamily = normalizeTerminalFontFamily(inputValue)

  if (!normalizedFamily) {
    return DEFAULT_TERMINAL_FONT_FAMILY
  }

  const primaryFontFamily =
    normalizedFamily.includes(',') || /['"]/.test(normalizedFamily)
      ? normalizedFamily
      : quoteFontFamilyString(normalizedFamily)

  return `${primaryFontFamily}, ${DEFAULT_TERMINAL_FONT_FAMILY}`
}

export function setTerminalFontFamilyFromConfig(inputValue: unknown): void {
  $terminalFontFamily.set(normalizeTerminalFontFamily(inputValue))
}

type FontFaceSetLoader = Pick<FontFaceSet, 'load'>

function getBrowserFontFaceSet(): FontFaceSetLoader | undefined {
  return typeof document === 'undefined' ? undefined : document.fonts
}

export async function warmTerminalFontFamily(
  fontFamily: string,
  fontSet: FontFaceSetLoader | undefined = getBrowserFontFaceSet()
): Promise<void> {
  if (!fontSet?.load) {
    return
  }

  await Promise.allSettled(
    ['400', '700', 'italic 400'].map(descriptor =>
      Promise.resolve().then(() => fontSet.load(`${descriptor} 11px ${fontFamily}`))
    )
  )
}

export async function prepareTerminalFontFamily(
  getLatestFont: () => string,
  isSubscriptionActive: () => boolean,
  warmFamily: (fontFamily: string) => Promise<void> = warmTerminalFontFamily
): Promise<string | null> {
  let activeCandidate = getLatestFont()

  while (isSubscriptionActive()) {
    await warmFamily(activeCandidate)

    if (!isSubscriptionActive()) {
      return null
    }

    const currentLatest = getLatestFont()

    if (currentLatest === activeCandidate) {
      return activeCandidate
    }

    activeCandidate = currentLatest
  }

  return null
}

export interface TerminalFontTarget {
  options: { fontFamily?: string }
  rows: number
  refresh: (start: number, end: number) => void
}

interface ApplyTerminalFontOptions {
  clearTextureAtlas: () => void
  fit: () => void
  fontFamily: string
  isCurrent: () => boolean
  term: TerminalFontTarget
  warm?: (fontFamily: string) => Promise<void>
}

export async function applyTerminalFontFamily({
  clearTextureAtlas,
  fit,
  fontFamily,
  isCurrent,
  term,
  warm = warmTerminalFontFamily
}: ApplyTerminalFontOptions): Promise<boolean> {
  await warm(fontFamily)

  if (!isCurrent()) {
    return false
  }

  term.options.fontFamily = fontFamily
  fit()
  clearTextureAtlas()

  if (term.rows > 0) {
    term.refresh(0, term.rows - 1)
  }

  return true
}

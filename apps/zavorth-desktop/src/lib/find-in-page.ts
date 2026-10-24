import { isImeComposing } from './ime'

export function formatMatchLabel(
  queryPattern: string,
  rawCurrentIndex: number,
  rawTotalMatches: number
): string {
  if (!queryPattern) {
    return ''
  }

  const normalizedTotal = Number.isFinite(rawTotalMatches) && rawTotalMatches > 0
    ? Math.floor(rawTotalMatches)
    : 0

  if (normalizedTotal === 0) {
    return '0/0'
  }

  const boundedOrdinal = Number.isFinite(rawCurrentIndex) ? Math.floor(rawCurrentIndex) : 0
  const clampedOrdinal = Math.min(Math.max(boundedOrdinal, 0), normalizedTotal)

  return `${clampedOrdinal}/${normalizedTotal}`
}

export type FindBarKeyAction = 'close' | 'next' | 'previous' | null

export interface FindBarKeyEvent {
  key: string
  shiftKey?: boolean
  metaKey?: boolean
  ctrlKey?: boolean
  altKey?: boolean
  isComposing?: boolean
  keyCode?: number
  nativeEvent?: { isComposing?: boolean; keyCode?: number }
}

export interface FindBarActionOptions {
  inInput?: boolean
}

export function findBarKeyAction(
  keyboardEvent: FindBarKeyEvent,
  options: FindBarActionOptions = {}
): FindBarKeyAction {
  if (keyboardEvent.altKey) {
    return null
  }

  const hasModifier = Boolean(keyboardEvent.metaKey || keyboardEvent.ctrlKey)

  if (keyboardEvent.key === 'Escape') {
    return hasModifier ? null : 'close'
  }

  if (hasModifier && keyboardEvent.key.toLowerCase() === 'g') {
    return keyboardEvent.shiftKey ? 'previous' : 'next'
  }

  if (
    keyboardEvent.key === 'Enter' &&
    !hasModifier &&
    options.inInput &&
    !isImeComposing(keyboardEvent)
  ) {
    return keyboardEvent.shiftKey ? 'previous' : 'next'
  }

  return null
}

const OWNED_COMBOS = new Set<string>(['mod+g', 'mod+shift+g', 'escape'])

export function findBarClaimsCombo(comboRepresentation: string): boolean {
  return OWNED_COMBOS.has(comboRepresentation)
}

import { isImeComposing } from './ime'

export function formatMatchLabel(query: string, activeMatchOrdinal: number, matchCount: number): string {
  if (!query) {
    return ''
  }

  const count = Number.isFinite(matchCount) && matchCount > 0 ? Math.floor(matchCount) : 0
  if (count === 0) {
    return '0/0'
  }

  const rawOrdinal = Number.isFinite(activeMatchOrdinal) ? Math.floor(activeMatchOrdinal) : 0
  const normalizedOrdinal = Math.min(Math.max(rawOrdinal, 0), count)

  return `${normalizedOrdinal}/${count}`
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

export function findBarKeyAction(
  event: FindBarKeyEvent,
  options: { inInput?: boolean } = {}
): FindBarKeyAction {
  if (event.altKey) {
    return null
  }

  const isModifierActive = Boolean(event.metaKey || event.ctrlKey)

  if (event.key === 'Escape') {
    return isModifierActive ? null : 'close'
  }

  if (isModifierActive && event.key.toLowerCase() === 'g') {
    return event.shiftKey ? 'previous' : 'next'
  }

  if (event.key === 'Enter' && !isModifierActive && options.inInput && !isImeComposing(event)) {
    return event.shiftKey ? 'previous' : 'next'
  }

  return null
}

export function findBarClaimsCombo(comboSequence: string): boolean {
  return comboSequence === 'mod+g' || comboSequence === 'mod+shift+g' || comboSequence === 'escape'
}

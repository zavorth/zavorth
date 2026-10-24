import { atom } from 'nanostores'

import { normalizeHex } from './color'

export const $accentOverride = atom<string | null>(null)

export function setAccentOverride(color: string | null): void {
  if (color === null) {
    $accentOverride.set(null)
    return
  }

  const normalized = normalizeHex(color)
  if (normalized) {
    $accentOverride.set(normalized)
  }
}

import { atom } from 'nanostores'
import { releaseTypingFocus } from '@/components/ui/keyboard-first'

export const $commandPaletteOpen = atom<boolean>(false)
export const $commandPalettePage = atom<string | null>(null)
export const $commandPaletteSeed = atom<string | null>(null)

export function openCommandPalette(): void {
  $commandPaletteOpen.set(true)
}

export function openCommandPalettePage(targetPage: string, initialSeedText?: string): void {
  $commandPalettePage.set(targetPage)

  if (initialSeedText) {
    $commandPaletteSeed.set(initialSeedText)
  }

  $commandPaletteOpen.set(true)
}

function updatePaletteVisibility(shouldBeOpen: boolean): void {
  const previouslyOpen = $commandPaletteOpen.get()
  $commandPaletteOpen.set(shouldBeOpen)

  if (!shouldBeOpen) {
    $commandPalettePage.set(null)
    $commandPaletteSeed.set(null)

    if (previouslyOpen) {
      releaseTypingFocus()
    }
  }
}

export function closeCommandPalette(): void {
  updatePaletteVisibility(false)
}

export function setCommandPaletteOpen(isOpen: boolean): void {
  updatePaletteVisibility(isOpen)
}

export function toggleCommandPalette(): void {
  updatePaletteVisibility(!$commandPaletteOpen.get())
}

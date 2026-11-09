import { atom, type WritableAtom } from 'nanostores'
import { releaseTypingFocus } from '@/components/ui/keyboard-first'

export interface ICommandPaletteFocusPort {
  restoreTypingFocus(): void
}

export class DefaultCommandPaletteFocusPort implements ICommandPaletteFocusPort {
  public restoreTypingFocus(): void {
    releaseTypingFocus()
  }
}

export interface CommandPaletteState {
  readonly isOpen: boolean
  readonly activePage: string | null
  readonly searchSeed: string | null
}

export class CommandPaletteOrchestrator {
  private readonly openAtom: WritableAtom<boolean>
  private readonly pageAtom: WritableAtom<string | null>
  private readonly seedAtom: WritableAtom<string | null>
  private readonly focusPort: ICommandPaletteFocusPort

  constructor(
    openAtom: WritableAtom<boolean>,
    pageAtom: WritableAtom<string | null>,
    seedAtom: WritableAtom<string | null>,
    focusPort: ICommandPaletteFocusPort = new DefaultCommandPaletteFocusPort()
  ) {
    this.openAtom = openAtom
    this.pageAtom = pageAtom
    this.seedAtom = seedAtom
    this.focusPort = focusPort
  }

  public open(): void {
    this.openAtom.set(true)
  }

  public openToPage(pageTarget: string, initialQuery?: string): void {
    this.pageAtom.set(pageTarget)
    if (initialQuery !== undefined) {
      this.seedAtom.set(initialQuery)
    }
    this.openAtom.set(true)
  }

  public setVisibility(targetVisibility: boolean): void {
    const wasVisible = this.openAtom.get()
    this.openAtom.set(targetVisibility)

    if (!targetVisibility) {
      this.pageAtom.set(null)
      this.seedAtom.set(null)
      if (wasVisible) {
        this.focusPort.restoreTypingFocus()
      }
    }
  }

  public close(): void {
    this.setVisibility(false)
  }

  public toggle(): void {
    this.setVisibility(!this.openAtom.get())
  }
}

export const $commandPaletteOpen = atom<boolean>(false)
export const $commandPalettePage = atom<string | null>(null)
export const $commandPaletteSeed = atom<string | null>(null)

export const commandPaletteOrchestrator = new CommandPaletteOrchestrator(
  $commandPaletteOpen,
  $commandPalettePage,
  $commandPaletteSeed
)

export function openCommandPalette(): void {
  commandPaletteOrchestrator.open()
}

export function openCommandPalettePage(page: string, seed?: string): void {
  commandPaletteOrchestrator.openToPage(page, seed)
}

export function closeCommandPalette(): void {
  commandPaletteOrchestrator.close()
}

export function setCommandPaletteOpen(open: boolean): void {
  commandPaletteOrchestrator.setVisibility(open)
}

export function toggleCommandPalette(): void {
  commandPaletteOrchestrator.toggle()
}

import type { GlobalShortcutLike } from './quick-entry'

export const DEFAULT_HUD_SNAP_SHORTCUT = 'CommandOrControl+Shift+G'

export interface HudSnapShortcutController {
  register(): boolean
  dispose(): void
}

export class HudSnapShortcutManager implements HudSnapShortcutController {
  private activeShortcutKey: string | null = null

  constructor(
    private readonly globalShortcut: GlobalShortcutLike,
    private readonly onTrigger: () => void,
    private readonly shortcutChord: string = DEFAULT_HUD_SNAP_SHORTCUT
  ) {}

  public register(): boolean {
    this.dispose()

    let registrationSucceeded = false
    try {
      if (!this.globalShortcut.isRegistered(this.shortcutChord)) {
        registrationSucceeded = this.globalShortcut.register(this.shortcutChord, this.onTrigger)
      }
    } catch {
      registrationSucceeded = false
    }

    this.activeShortcutKey = registrationSucceeded ? this.shortcutChord : null
    return registrationSucceeded
  }

  public dispose(): void {
    if (this.activeShortcutKey) {
      try {
        this.globalShortcut.unregister(this.activeShortcutKey)
      } catch {
        // Tolerant teardown
      }
      this.activeShortcutKey = null
    }
  }
}

export function createHudSnapShortcut(
  globalShortcut: GlobalShortcutLike,
  onSnap: () => void
): HudSnapShortcutController {
  return new HudSnapShortcutManager(globalShortcut, onSnap)
}

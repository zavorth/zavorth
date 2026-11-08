const VALID_MODIFIERS = new Set(['alt', 'option', 'ctrl', 'control', 'shift', 'cmd', 'command', 'super']);
const VALID_KEYS = new Set([
  'space', 'enter', 'tab', 'escape', 'esc', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6',
  'f7', 'f8', 'f9', 'f10', 'f11', 'f12',
]);

/**
 * Immutable value object representing a global accelerator keyboard chord.
 */
export class CompanionShortcutChord {
  public readonly chord: string;

  constructor(rawChord: string) {
    const normalized = CompanionShortcutChord.normalize(rawChord);
    if (!normalized) {
      throw new Error(`Invalid accelerator chord: "${rawChord}". Expected format e.g. "Alt+Space" or "Ctrl+Shift+Space".`);
    }
    this.chord = normalized;
    Object.freeze(this);
  }

  public static create(rawChord: string): CompanionShortcutChord {
    return new CompanionShortcutChord(rawChord);
  }

  public static defaultChord(): CompanionShortcutChord {
    return new CompanionShortcutChord('Alt+Space');
  }

  public equals(other: CompanionShortcutChord): boolean {
    return this.chord.toLowerCase() === other.chord.toLowerCase();
  }

  private static normalize(raw: string): string | null {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;

    const parts = trimmed.split('+').map(p => p.trim());
    if (parts.length === 0) return null;

    const key = parts[parts.length - 1].toLowerCase();
    const isAlphanumeric = /^[a-z0-9]$/i.test(key);
    const isSpecialKey = VALID_KEYS.has(key);

    if (!isAlphanumeric && !isSpecialKey) {
      return null;
    }

    const modifiers = parts.slice(0, -1).map(m => m.toLowerCase());
    for (const mod of modifiers) {
      if (!VALID_MODIFIERS.has(mod)) {
        return null;
      }
    }

    // Capitalize properly
    const capitalizedMods = modifiers.map(m => {
      if (m === 'ctrl' || m === 'control') return 'Ctrl';
      if (m === 'alt' || m === 'option') return 'Alt';
      if (m === 'shift') return 'Shift';
      if (m === 'cmd' || m === 'command') return 'Cmd';
      return m.charAt(0).toUpperCase() + m.slice(1);
    });

    const capitalizedKey = key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1);
    return [...capitalizedMods, capitalizedKey].join('+');
  }
}

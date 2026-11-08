import { describe, it, expect } from '@jest/globals';
import { CompanionShortcutChord } from '../../../../src/domain/surface/companion/domain/value-objects/CompanionShortcutChord.js';

describe('CompanionShortcutChord Value Object', () => {
  it('should normalize valid accelerator chord', () => {
    const chord = CompanionShortcutChord.create('alt+space');
    expect(chord.chord).toBe('Alt+Space');
  });

  it('should normalize complex multi-modifier chord', () => {
    const chord = CompanionShortcutChord.create('ctrl+shift+space');
    expect(chord.chord).toBe('Ctrl+Shift+Space');
  });

  it('should provide default chord Alt+Space', () => {
    const defaultChord = CompanionShortcutChord.defaultChord();
    expect(defaultChord.chord).toBe('Alt+Space');
  });

  it('should compare chords case-insensitively', () => {
    const a = CompanionShortcutChord.create('Alt+Space');
    const b = CompanionShortcutChord.create('alt+space');
    expect(a.equals(b)).toBe(true);
  });

  it('should reject invalid keys or modifiers', () => {
    expect(() => CompanionShortcutChord.create('')).toThrow('Invalid accelerator chord');
    expect(() => CompanionShortcutChord.create('InvalidMod+Space')).toThrow('Invalid accelerator chord');
    expect(() => CompanionShortcutChord.create('Ctrl+')).toThrow('Invalid accelerator chord');
  });
});

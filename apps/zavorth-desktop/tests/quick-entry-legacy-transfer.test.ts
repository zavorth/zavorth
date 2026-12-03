import { describe, expect, it, vi } from 'vitest';
import {
  createQuickEntryShortcut,
  DEFAULT_QUICK_ENTRY_SHORTCUT,
  type GlobalShortcutLike,
  parseQuickEntryShortcut,
  quickEntryWindowBounds,
  sanitizeQuickEntrySettings,
} from '../electron/surfaces/quick-entry';
import {
  initialQuickComposerState,
  QUICK_TARGET_CURRENT,
  QUICK_TARGET_NEW,
  quickComposerReducer,
} from '../src/app/quick-entry/quick-entry-state';
import { isSubmitEnter } from '../src/app/quick-entry/ime';

function fakeGlobalShortcut(options: { register?: boolean; taken?: string[] } = {}) {
  const held = new Set(options.taken ?? []);
  const globalShortcut: GlobalShortcutLike = {
    isRegistered: vi.fn((accelerator: string) => held.has(accelerator)),
    register: vi.fn((accelerator: string) => {
      if (options.register === false) return false;
      held.add(accelerator);
      return true;
    }),
    unregister: vi.fn((accelerator: string) => {
      held.delete(accelerator);
    }),
  };
  return { globalShortcut, held };
}

describe('Quick Entry legacy transfer', () => {
  it('normalizes accelerators and rejects bare keys and reserved Escape', () => {
    expect(parseQuickEntryShortcut('cmdorctrl+shift+space')).toEqual({
      accelerator: 'CommandOrControl+Shift+Space',
      ok: true,
    });
    expect(parseQuickEntryShortcut('K')).toEqual({ ok: false, reason: 'no-modifier' });
    expect(parseQuickEntryShortcut('Ctrl+Escape')).toEqual({ ok: false, reason: 'reserved' });
    expect(sanitizeQuickEntrySettings(undefined)).toEqual({
      enabled: true,
      shortcut: DEFAULT_QUICK_ENTRY_SHORTCUT,
    });
  });

  it('registers CommandOrControl+Shift+Space and detects taken chords', () => {
    const { globalShortcut } = fakeGlobalShortcut();
    const controller = createQuickEntryShortcut(globalShortcut, vi.fn());
    expect(controller.apply({ enabled: true, shortcut: DEFAULT_QUICK_ENTRY_SHORTCUT })).toEqual({
      error: null,
      registered: true,
      shortcut: DEFAULT_QUICK_ENTRY_SHORTCUT,
    });

    const taken = fakeGlobalShortcut({ taken: [DEFAULT_QUICK_ENTRY_SHORTCUT] });
    const takenCtrl = createQuickEntryShortcut(taken.globalShortcut, vi.fn());
    expect(takenCtrl.apply({ enabled: true, shortcut: DEFAULT_QUICK_ENTRY_SHORTCUT })).toEqual({
      error: 'taken',
      registered: false,
      shortcut: DEFAULT_QUICK_ENTRY_SHORTCUT,
    });
    controller.dispose();
  });

  it('computes spotlight bounds centered horizontally near top fraction', () => {
    expect(quickEntryWindowBounds({ x: 100, y: 50, width: 1600, height: 1000 })).toEqual({
      width: 640,
      height: 168,
      x: 580,
      y: 270,
    });
  });

  it('runs quickComposerReducer and IME enter checks faithfully', () => {
    const connected = quickComposerReducer(initialQuickComposerState, {
      type: 'state',
      connected: true,
      sessions: [{ id: 's1', title: 'Session 1' }],
    }).state;
    const edited = quickComposerReducer(connected, { type: 'edit', draft: '  hello  ' }).state;
    const targeted = quickComposerReducer(edited, { type: 'target', target: QUICK_TARGET_NEW }).state;
    const submitted = quickComposerReducer(targeted, { type: 'submit' });

    expect(submitted.send).toEqual({ text: 'hello', target: QUICK_TARGET_NEW });
    expect(submitted.state.draft).toBe('');
    expect(submitted.state.visible).toBe(false);

    const shownAgain = quickComposerReducer(submitted.state, { type: 'shown' }).state;
    expect(shownAgain.visible).toBe(true);
    expect(shownAgain.target).toBe(QUICK_TARGET_CURRENT);

    expect(isSubmitEnter({ key: 'Enter', isComposing: false })).toBe(true);
    expect(isSubmitEnter({ key: 'Enter', isComposing: true })).toBe(false);
    expect(isSubmitEnter({ key: 'Enter', keyCode: 229 })).toBe(false);
  });
});

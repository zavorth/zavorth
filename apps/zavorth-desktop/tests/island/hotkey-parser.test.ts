import { describe, expect, it } from 'vitest';
import {
  formatAcceleratorChips,
  parseAcceleratorFromKeyboardEvent,
  parseAcceleratorString,
} from '../../src/app/island/domain/hotkey-parser';

function captureEvent(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', init);
}

describe('Zavorth Island Hotkey Parser - Keyboard Event Capture', () => {
  it('builds CommandOrControl chords mirroring the main process convention', () => {
    expect(
      parseAcceleratorFromKeyboardEvent(
        captureEvent({ key: ' ', ctrlKey: true, shiftKey: true }),
      ),
    ).toEqual({ status: 'ok', accelerator: 'CommandOrControl+Shift+Space' });

    expect(
      parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'k', metaKey: true })),
    ).toEqual({ status: 'ok', accelerator: 'CommandOrControl+K' });

    expect(
      parseAcceleratorFromKeyboardEvent(
        captureEvent({ key: 'p', ctrlKey: true, altKey: true }),
      ),
    ).toEqual({ status: 'ok', accelerator: 'CommandOrControl+Alt+P' });
  });

  it('captures bare keys and shift-chorded letters', () => {
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'F8' }))).toEqual({
      status: 'ok',
      accelerator: 'F8',
    });
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'A', shiftKey: true }))).toEqual({
      status: 'ok',
      accelerator: 'Shift+A',
    });
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: '8' }))).toEqual({
      status: 'ok',
      accelerator: '8',
    });
  });

  it('maps physical key aliases onto Electron key names', () => {
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'ArrowUp' }))).toEqual({
      status: 'ok',
      accelerator: 'Up',
    });
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'PageUp' }))).toEqual({
      status: 'ok',
      accelerator: 'Pageup',
    });
    expect(
      parseAcceleratorFromKeyboardEvent(captureEvent({ key: ',', ctrlKey: true })),
    ).toEqual({ status: 'ok', accelerator: 'CommandOrControl+Comma' });
  });

  it('reserves Escape for cancellation regardless of modifiers', () => {
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'Escape' }))).toEqual({
      status: 'escape_reserved',
    });
    expect(
      parseAcceleratorFromKeyboardEvent(
        captureEvent({ key: 'Escape', ctrlKey: true, shiftKey: true }),
      ),
    ).toEqual({ status: 'escape_reserved' });
  });

  it('keeps capture alive for bare modifiers and rejects keys outside the set', () => {
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'Shift' }))).toEqual({
      status: 'modifier_only',
    });
    expect(
      parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'Control', ctrlKey: true })),
    ).toEqual({ status: 'modifier_only' });

    // Shift+1 types '!', which is not part of Electron's key set.
    expect(
      parseAcceleratorFromKeyboardEvent(captureEvent({ key: '!', shiftKey: true })),
    ).toEqual({ status: 'invalid_key' });
    expect(parseAcceleratorFromKeyboardEvent(captureEvent({ key: 'Dead' }))).toEqual({
      status: 'invalid_key',
    });
  });
});

describe('Zavorth Island Hotkey Parser - Accelerator String Validation', () => {
  it('normalizes whitespace and accepts canonical combos fail-closed', () => {
    expect(parseAcceleratorString('  CommandOrControl + Space  ')).toEqual({
      status: 'ok',
      accelerator: 'CommandOrControl+Space',
    });
    expect(parseAcceleratorString('F8')).toEqual({ status: 'ok', accelerator: 'F8' });
    expect(parseAcceleratorString('Ctrl+Shift+A')).toEqual({
      status: 'ok',
      accelerator: 'Ctrl+Shift+A',
    });
  });

  it('rejects malformed, empty, and half-combo strings', () => {
    expect(parseAcceleratorString('')).toEqual({ status: 'invalid' });
    expect(parseAcceleratorString('   ')).toEqual({ status: 'invalid' });
    expect(parseAcceleratorString('Ctrl++A')).toEqual({ status: 'invalid' });
    expect(parseAcceleratorString('Ctrl+Shift')).toEqual({ status: 'invalid' });
    expect(parseAcceleratorString('Foo+A')).toEqual({ status: 'invalid' });
    expect(parseAcceleratorString('Ctrl+Bar')).toEqual({ status: 'invalid' });
  });
});

describe('Zavorth Island Hotkey Parser - Render Chips', () => {
  it('maps platform modifiers onto friendly hardcoded chips', () => {
    expect(formatAcceleratorChips('CommandOrControl+Shift+Space')).toEqual([
      'Ctrl',
      'Shift',
      'Space',
    ]);
    expect(formatAcceleratorChips('Alt+P')).toEqual(['Alt', 'P']);
    expect(formatAcceleratorChips('F8')).toEqual(['F8']);
  });

  it('returns no chips for invalid accelerators', () => {
    expect(formatAcceleratorChips('not a combo')).toEqual([]);
    expect(formatAcceleratorChips('')).toEqual([]);
  });
});

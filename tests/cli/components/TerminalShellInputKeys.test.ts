import { reduceTerminalShellInput } from '../../../src/presentation/cli/ZavorthCliTerminalShell.js';

function state(value: string, cursor: number, history: string[] = []) {
  return { value, cursor, paletteOpen: false, voiceArmed: false, history, historyIndex: null as number | null };
}

describe('terminal shell input navigation keys', () => {
  it('moves the cursor left and right', () => {
    expect(reduceTerminalShellInput(state('ab', 1), { type: 'key', key: 'arrowleft' }).cursor).toBe(0);
    expect(reduceTerminalShellInput(state('ab', 1), { type: 'key', key: 'arrowright' }).cursor).toBe(2);
    expect(reduceTerminalShellInput(state('ab', 0), { type: 'key', key: 'arrowleft' }).cursor).toBe(0);
  });

  it('jumps to line start and end', () => {
    expect(reduceTerminalShellInput(state('ab\ncde', 5), { type: 'key', key: 'home' }).cursor).toBe(3);
    expect(reduceTerminalShellInput(state('ab\ncde', 3), { type: 'key', key: 'end' }).cursor).toBe(6);
  });

  it('deletes forward without touching history', () => {
    const next = reduceTerminalShellInput(state('abc', 1), { type: 'key', key: 'delete' });
    expect(next.value).toBe('ac');
    expect(next.cursor).toBe(1);
  });

  it('jumps words with ctrl+arrows', () => {
    expect(reduceTerminalShellInput(state('foo bar', 7), { type: 'key', key: 'ctrl+arrowleft' }).cursor).toBe(4);
    expect(reduceTerminalShellInput(state('foo bar', 0), { type: 'key', key: 'ctrl+arrowright' }).cursor).toBe(3);
  });

  it('moves inside multiline text instead of history', () => {
    const moved = reduceTerminalShellInput(state('ab\ncd', 4, ['old']), { type: 'key', key: 'arrowup' });
    expect(moved.value).toBe('ab\ncd');
    expect(moved.cursor).toBe(1);
    const down = reduceTerminalShellInput(state('ab\ncd', 1, ['old']), { type: 'key', key: 'arrowdown' });
    expect(down.cursor).toBe(4);
  });

  it('keeps single-line history behavior unchanged', () => {
    const up = reduceTerminalShellInput(state('', 0, ['first', 'second']), { type: 'key', key: 'arrowup' });
    expect(up.value).toBe('second');
  });
});

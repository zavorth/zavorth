import {
  cursorLineCol,
  isFirstLine,
  isLastLine,
  lineEndOffset,
  lineStartOffset,
  moveCursorVertically,
  moveCursorWord,
  offsetFromLineCol,
  renderEditorWithCursor,
  splitEditorLines,
} from '../../../src/presentation/cli/components/TerminalMultilineEditor.js';

describe('TerminalMultilineEditor', () => {
  it('splits lines and locates cursor line/col', () => {
    expect(splitEditorLines('a\nbc')).toEqual(['a', 'bc']);
    expect(cursorLineCol('a\nbc', 0)).toEqual({ line: 0, column: 0 });
    expect(cursorLineCol('a\nbc', 2)).toEqual({ line: 1, column: 0 });
    expect(cursorLineCol('a\nbc', 4)).toEqual({ line: 1, column: 2 });
  });

  it('converts line/col back to offsets', () => {
    const lines = splitEditorLines('ab\ncde');
    expect(offsetFromLineCol(lines, 1, 2)).toBe(5);
    expect(offsetFromLineCol(lines, 1, 99)).toBe(6);
  });

  it('finds line boundaries', () => {
    expect(lineStartOffset('ab\ncde', 5)).toBe(3);
    expect(lineEndOffset('ab\ncde', 3)).toBe(6);
    expect(lineEndOffset('abc', 1)).toBe(3);
  });

  it('moves vertically preserving column', () => {
    expect(moveCursorVertically('abcdef\nxy', 4, 1)).toBe(9);
    expect(moveCursorVertically('ab\ncdef', 5, -1)).toBe(2);
    expect(moveCursorVertically('single', 3, 1)).toBe(3);
  });

  it('detects edge lines', () => {
    expect(isFirstLine('a\nb', 0)).toBe(true);
    expect(isFirstLine('a\nb', 2)).toBe(false);
    expect(isLastLine('a\nb', 2)).toBe(true);
    expect(isLastLine('a\nb', 0)).toBe(false);
  });

  it('jumps words in both directions', () => {
    expect(moveCursorWord('foo bar', 7, -1)).toBe(4);
    expect(moveCursorWord('foo bar', 0, 1)).toBe(3);
    expect(moveCursorWord('foo  bar', 5, -1)).toBe(0);
  });

  it('renders a visible block cursor', () => {
    expect(renderEditorWithCursor('', 0, 'Ask')).toBe('Ask');
    expect(renderEditorWithCursor('ab', 2, 'Ask')).toBe('ab▌');
    expect(renderEditorWithCursor('ab', 1, 'Ask')).toBe('a▌b');
  });
});

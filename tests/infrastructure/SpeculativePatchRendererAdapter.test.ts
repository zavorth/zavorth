import { SpeculativePatchRendererAdapter } from '../../src/shared/infrastructure/autonomy/SpeculativePatchRendererAdapter.js';

describe('SpeculativePatchRendererAdapter', () => {
  const renderer = new SpeculativePatchRendererAdapter();

  it('replaces only the first occurrence', () => {
    expect(renderer.applyHunk('a a a', 'a', 'b')).toBe('b a a');
  });

  it('normalizes CRLF line endings before matching', () => {
    expect(renderer.applyHunk('line1\r\nline2', 'line1\nline2', 'done')).toBe('done');
  });

  it('leaves content untouched on empty search or no match', () => {
    expect(renderer.applyHunk('hello', '', 'x')).toBe('hello');
    expect(renderer.applyHunk('hello', 'missing', 'x')).toBe('hello');
  });
});

import { createTwoFilesPatch } from 'diff';
import { HybridPatchEngine } from '../../../../src/domain/workspace/patch/hybridPatchEngine.js';

const engine = new HybridPatchEngine();

describe('HybridPatchEngine.applyChunks', () => {
  it('applies an exact anchored chunk and reports the winning strategy', () => {
    const result = engine.applyChunks('line 1\nline 2: target\nline 3\n', [
      { targetContent: 'line 2: target', replacementContent: 'line 2: replaced', startLine: 2 },
    ]);
    expect(result.success).toBe(true);
    expect(result.appliedCount).toBe(1);
    expect(result.patchedContent).toBe('line 1\nline 2: replaced\nline 3\n');
    expect(typeof result.strategy).toBe('string');
  });

  it('recovers from line drift without new line numbers', () => {
    const shifted = 'new 1\nnew 2\nnew 3\nline 1\nline 2: target\nline 3\n';
    const result = engine.applyChunks(shifted, [
      { targetContent: 'line 2: target', replacementContent: 'line 2: healed', startLine: 2 },
    ]);
    expect(result.success).toBe(true);
    expect(result.patchedContent).toContain('line 2: healed');
  });

  it('tolerates trailing-whitespace drift', () => {
    const content = 'function hello() {   \n  return 1;\n}\n';
    const result = engine.applyChunks(content, [
      { targetContent: 'function hello() {\n  return 1;\n}', replacementContent: 'function hello() {\n  return 2;\n}' },
    ]);
    expect(result.success).toBe(true);
    expect(result.patchedContent).toContain('return 2;');
  });

  it('fails closed on ambiguous targets without partial writes', () => {
    const content = 'same\nsame\nsame\n';
    const result = engine.applyChunks(content, [
      { targetContent: 'same', replacementContent: 'other' },
    ]);
    expect(result.success).toBe(false);
    expect(result.patchedContent).toBe(content);
    expect(result.appliedCount).toBe(0);
    expect(typeof result.suggestion).toBe('string');
  });

  it('rejects invalid chunk input with guidance', () => {
    const content = 'hello\n';
    const result = engine.applyChunks(content, []);
    expect(result.success).toBe(false);
    expect(result.patchedContent).toBe(content);
    expect(typeof result.suggestion).toBe('string');
  });
});

describe('HybridPatchEngine.applyUnifiedDiff', () => {
  it('applies an exact unified diff', () => {
    const patch = createTwoFilesPatch('item.txt', 'item.txt', 'one\n', 'two\n', 'current', 'proposed');
    const result = engine.applyUnifiedDiff('one\n', patch);
    expect(result.success).toBe(true);
    expect(result.patchedContent).toBe('two\n');
  });

  it('applies across line-ending drift via normalization', () => {
    const patch = createTwoFilesPatch('item.txt', 'item.txt', 'one\ntwo\n', 'one\nTWO\n', 'current', 'proposed');
    const result = engine.applyUnifiedDiff('one\r\ntwo\r\n', patch);
    expect(result.success).toBe(true);
    expect(result.patchedContent).toContain('TWO');
  });

  it('rejects incompatible diffs without changes and with guidance', () => {
    const patch = createTwoFilesPatch('item.txt', 'item.txt', 'alpha\n', 'beta\n', 'current', 'proposed');
    const result = engine.applyUnifiedDiff('one\n', patch);
    expect(result.success).toBe(false);
    expect(result.patchedContent).toBe('one\n');
    expect(typeof result.error).toBe('string');
    expect(typeof result.suggestion).toBe('string');
  });

  it('rejects empty patch text', () => {
    const result = engine.applyUnifiedDiff('one\n', '   ');
    expect(result.success).toBe(false);
    expect(result.patchedContent).toBe('one\n');
  });
});

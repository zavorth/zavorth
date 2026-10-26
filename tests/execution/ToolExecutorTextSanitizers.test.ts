import {
  isSelfHealableErrorText,
  sanitizeClassNameForFileLookup,
  stripOpeningCodeFence,
  stripClosingCodeFence,
} from '../../src/domain/execution/infrastructure/executors/ToolExecutor.js';

describe('isSelfHealableErrorText', () => {
  it('detects error class names inside stacks', () => {
    expect(isSelfHealableErrorText('at Foo\n    SyntaxError: unexpected token')).toBe(true);
  });

  it('detects error class names inside messages', () => {
    expect(isSelfHealableErrorText('TypeError: cannot read property x of undefined')).toBe(true);
  });

  it('rejects unrelated error text', () => {
    expect(isSelfHealableErrorText('Network connection refused')).toBe(false);
  });

  it('rejects empty text', () => {
    expect(isSelfHealableErrorText('')).toBe(false);
  });
});

describe('sanitizeClassNameForFileLookup', () => {
  it('replaces disallowed characters with underscores', () => {
    expect(sanitizeClassNameForFileLookup('Mcp Tool!Wrapper')).toBe('Mcp_Tool_Wrapper');
  });

  it('keeps letters, digits and underscores unchanged', () => {
    expect(sanitizeClassNameForFileLookup('BackgroundSwarmManager_2')).toBe('BackgroundSwarmManager_2');
  });

  it('returns empty string for empty input', () => {
    expect(sanitizeClassNameForFileLookup('')).toBe('');
  });
});

describe('stripOpeningCodeFence', () => {
  it('strips fence line with language and newline', () => {
    expect(stripOpeningCodeFence('```typescript\nconst x = 1;')).toBe('const x = 1;');
  });

  it('strips bare fence line with newline', () => {
    expect(stripOpeningCodeFence('```\nplain')).toBe('plain');
  });

  it('keeps content unchanged when there is no newline after the fence', () => {
    expect(stripOpeningCodeFence('```js')).toBe('```js');
  });

  it('keeps content unchanged when fence line has non-letter content', () => {
    expect(stripOpeningCodeFence('```js extra\ncode')).toBe('```js extra\ncode');
  });
});

describe('stripClosingCodeFence', () => {
  it('strips newline plus closing fence', () => {
    expect(stripClosingCodeFence('const x = 1;\n```')).toBe('const x = 1;');
  });

  it('strips CRLF plus closing fence including the carriage return', () => {
    expect(stripClosingCodeFence('const x = 1;\r\n```')).toBe('const x = 1;');
  });

  it('keeps content unchanged when fence has no preceding newline', () => {
    expect(stripClosingCodeFence('code```')).toBe('code```');
  });

  it('keeps bare fence unchanged', () => {
    expect(stripClosingCodeFence('```')).toBe('```');
  });
});

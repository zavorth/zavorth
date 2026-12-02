/**
 * Behavioural tests for the shared source scanner.
 *
 * Two gates depend on it, and they need different amounts of stripping — which
 * is the whole reason the module exports three functions rather than one. A
 * regression here is silent: a gate that counts or resolves the wrong text stops
 * being trustworthy, and nobody notices until it cries wolf or, worse, stays
 * quiet about a real break.
 */
import { describe, it, expect } from '@jest/globals';
import path from 'node:path';
import { stripComments, stripCode, stripTemplates } from '../../scripts/lib/strip-non-code.mjs';

const NL = String.fromCharCode(10);
const sample = [
  'const a = process.env.API_KEY;',
  '// const b = process.env.OTHER_KEY;',
  "const doc = 'process.env.EXAMPLE_KEY';",
  'const gen = `export { X } from \'./x.js\`;',
].join(NL);

describe('stripComments', () => {
  it('removes comments', () => {
    expect(stripComments(sample)).not.toContain('process.env.OTHER_KEY');
  });

  it('keeps quoted specifiers, because that is what the import gate looks for', () => {
    expect(stripComments(sample)).toContain('process.env.EXAMPLE_KEY');
  });
});

describe('stripCode', () => {
  it('keeps a real read', () => {
    expect(stripCode(sample)).toContain('process.env.API_KEY');
  });

  it('removes comments', () => {
    expect(stripCode(sample)).not.toContain('process.env.OTHER_KEY');
  });

  it('removes a read written as documentation inside a string', () => {
    expect(stripCode(sample)).not.toContain('process.env.EXAMPLE_KEY');
  });
});

describe('stripTemplates', () => {
  it('keeps quoted specifiers', () => {
    expect(stripTemplates(sample)).toContain('process.env.EXAMPLE_KEY');
  });

  it('removes code emitted into a template literal', () => {
    const emitted = stripTemplates(sample);
    // The generated specifier is gone; the surrounding assignment survives.
    expect(emitted).not.toContain('./x.js');
    expect(emitted).toContain('const gen =');
  });

  it('removes comments', () => {
    expect(stripTemplates(sample)).not.toContain('process.env.OTHER_KEY');
  });
});

describe('offset preservation', () => {
  it('keeps the line count, so reported line numbers stay honest', () => {
    for (const fn of [stripComments, stripCode, stripTemplates]) {
      expect(fn(sample).split(NL).length).toBe(sample.split(NL).length);
    }
  });

  it('keeps character positions of code after a literal', () => {
    const src = "const x = 'aaaa'; const y = 1;";
    const out = stripCode(src);
    expect(out).toContain('const y = 1;');
    expect(out.length).toBe(src.length);
  });
});

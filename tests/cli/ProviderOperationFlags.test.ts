import { describe, expect, it } from '@jest/globals';
import { parseZavorthCliFlags } from '../../src/presentation/cli/ZavorthCli';

describe('provider operation CLI flags', () => {
  it('parses per-operation provider and model flags', () => {
    const flags = parseZavorthCliFlags([
      '--provider-image',
      'gemini',
      '--model-image=gemini-2.5-flash',
      'chat',
    ]);

    expect(flags.providerByOperation).toEqual({ image: 'gemini' });
    expect(flags.modelByOperation).toEqual({ image: 'gemini-2.5-flash' });
  });

  it('parses the text operation independently from legacy --provider/--model', () => {
    const flags = parseZavorthCliFlags([
      '--provider-text',
      'deepseek',
      '--model-text',
      'deepseek-chat',
      'chat',
    ]);

    expect(flags.providerByOperation).toEqual({ text: 'deepseek' });
    expect(flags.modelByOperation).toEqual({ text: 'deepseek-chat' });
  });

  it('rejects conflicting values for the same operation', () => {
    expect(() => parseZavorthCliFlags([
      '--provider-image',
      'gemini',
      '--provider-image',
      'deepseek',
      'chat',
    ])).toThrow(/Conflicting --provider-image overrides/);
  });

  it('rejects unknown operation names', () => {
    expect(() => parseZavorthCliFlags([
      '--provider-vision',
      'gemini',
      'chat',
    ])).toThrow(/Unknown provider operation 'vision'/);
  });
});

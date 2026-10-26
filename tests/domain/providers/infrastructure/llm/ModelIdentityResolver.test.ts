import { resolveModelIdentity } from '../../../../../src/domain/providers/infrastructure/llm/ModelIdentityResolver.js';

describe('resolveModelIdentity', () => {
  const OLD_ENV = process.env;

  beforeEach(() => {
    process.env = { ...OLD_ENV };
    delete process.env.ZAVORTH_MODEL_ALIASES;
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  it('strips vendor prefixes so the same model shares identity across providers', () => {
    expect(resolveModelIdentity('nvidia/nemotron-3-super-120b-a12b').canonicalName)
      .toBe('nemotron-3-super-120b-a12b');
    expect(resolveModelIdentity('NVIDIA/Nemotron-3-Super-120B-A12B').canonicalName)
      .toBe('nemotron-3-super-120b-a12b');
    expect(resolveModelIdentity('openrouter:meta/llama-3.1-70b-instruct').canonicalName)
      .toBe('llama-3.1-70b-instruct');
  });

  it('strips date stamps and revision tags', () => {
    expect(resolveModelIdentity('deepseek-ai/deepseek-v4-pro-0813').canonicalName)
      .toBe('deepseek-v4-pro');
    expect(resolveModelIdentity('gpt-test-20260201').canonicalName).toBe('gpt-test');
    expect(resolveModelIdentity('claude-x:latest').canonicalName).toBe('claude-x');
  });

  it('falls back to default for empty names', () => {
    expect(resolveModelIdentity(null).canonicalName).toBe('default');
    expect(resolveModelIdentity('').canonicalName).toBe('default');
    expect(resolveModelIdentity(undefined).canonicalName).toBe('default');
  });

  it('applies user-provided alias mappings from the environment', () => {
    process.env.ZAVORTH_MODEL_ALIASES = JSON.stringify({ 'kimi-latest': 'kimi-k3' });
    expect(resolveModelIdentity('moonshotai/kimi-latest').canonicalName).toBe('kimi-k3');
  });

  it('ignores an invalid alias table without throwing', () => {
    process.env.ZAVORTH_MODEL_ALIASES = '{not json';
    expect(resolveModelIdentity('x/y').canonicalName).toBe('y');
  });
});

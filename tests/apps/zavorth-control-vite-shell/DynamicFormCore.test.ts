import { validateFieldValue } from '../../../apps/zavorth-control-vite-shell/src/components/dynamic-form/form-constraints.js';
import { splitSchemaByTier } from '../../../apps/zavorth-control-vite-shell/src/components/dynamic-form/form-tiers.js';
import { filterPropertiesBySearch, matchesFormSearch } from '../../../apps/zavorth-control-vite-shell/src/components/dynamic-form/form-search.js';
import { coerceFormFieldValue, parseControlName } from '../../../apps/zavorth-control-vite-shell/src/components/dynamic-form/dynamic-form.render.js';

describe('dynamic form constraints', () => {
  it('flags required empty values', () => {
    expect(validateFieldValue('name', { type: 'string', required: true }, '')).toHaveLength(1);
    expect(validateFieldValue('name', { type: 'string', required: true }, 'ok')).toHaveLength(0);
  });

  it('validates string length and pattern', () => {
    expect(validateFieldValue('s', { type: 'string', minLength: 3 }, 'ab')).toHaveLength(1);
    expect(validateFieldValue('s', { type: 'string', pattern: '^[a-z]+$' }, 'ABC')).toHaveLength(1);
    expect(validateFieldValue('s', { type: 'string', pattern: '^[a-z]+$' }, 'abc')).toHaveLength(0);
  });

  it('validates numbers and integers', () => {
    expect(validateFieldValue('n', { type: 'integer', minimum: 1, maximum: 5 }, 2.5)).toHaveLength(1);
    expect(validateFieldValue('n', { type: 'integer', minimum: 1, maximum: 5 }, 3)).toHaveLength(0);
    expect(validateFieldValue('n', { type: 'number' }, 'nan-value')).toHaveLength(1);
  });

  it('validates enum membership', () => {
    expect(validateFieldValue('e', { type: 'enum', enum: ['a', 'b'] }, 'c')).toHaveLength(1);
    expect(validateFieldValue('e', { type: 'enum', enum: ['a', 'b'] }, 'a')).toHaveLength(0);
  });
});

describe('dynamic form tiers and search', () => {
  it('splits common and advanced', () => {
    const split = splitSchemaByTier(
      { a: { type: 'string' }, b: { type: 'string', advanced: true } },
      { advancedPaths: [] },
    );
    expect(split.common.map((entry) => entry.key)).toEqual(['a']);
    expect(split.advanced.map((entry) => entry.key)).toEqual(['b']);
  });

  it('matches search across key, title and description', () => {
    expect(matchesFormSearch('apiKey', { type: 'string', title: 'API key' }, 'api')).toBe(true);
    expect(matchesFormSearch('other', { type: 'string' }, 'api')).toBe(false);
  });

  it('filters properties by query', () => {
    const filtered = filterPropertiesBySearch(
      { apiKey: { type: 'string' }, theme: { type: 'string' } },
      'api',
    );
    expect(Object.keys(filtered)).toEqual(['apiKey']);
  });
});

describe('sanitizer-safe control contract', () => {
  it('parses control names back to kind and path', () => {
    expect(parseControlName('zv-f:string:server.host')).toEqual({ kind: 'string', path: ['server', 'host'] });
    expect(parseControlName('zv-f:integer:retries')).toEqual({ kind: 'integer', path: ['retries'] });
    expect(parseControlName('other')).toBeNull();
    expect(parseControlName('zv-f:')).toBeNull();
  });

  it('coerces string values without checkbox state', () => {
    expect(coerceFormFieldValue('boolean', 'true')).toBe(true);
    expect(coerceFormFieldValue('boolean', 'false')).toBe(false);
    expect(coerceFormFieldValue('integer', '3')).toBe(3);
    expect(coerceFormFieldValue('number', '')).toBeUndefined();
    expect(coerceFormFieldValue('string', 'hi')).toBe('hi');
  });
});

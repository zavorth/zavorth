import { inferFormSchemaFromJson } from '../../../apps/zavorth-control-vite-shell/src/components/dynamic-form/json-schema-guess.js';

describe('inferFormSchemaFromJson', () => {
  it('infers scalar types', () => {
    const schema = inferFormSchemaFromJson({ name: 'x', retries: 3, ratio: 1.5, enabled: true });
    expect(schema.properties['name']?.type).toBe('string');
    expect(schema.properties['retries']?.type).toBe('integer');
    expect(schema.properties['ratio']?.type).toBe('number');
    expect(schema.properties['enabled']?.type).toBe('boolean');
  });

  it('infers nested objects and arrays', () => {
    const schema = inferFormSchemaFromJson({ nested: { level: 2 }, tags: ['a', 'b'] });
    expect(schema.properties['nested']?.type).toBe('object');
    expect(schema.properties['tags']?.type).toBe('array');
  });

  it('wraps non-objects in a value field', () => {
    expect(inferFormSchemaFromJson([1, 2]).properties['value']?.type).toBe('array');
    expect(inferFormSchemaFromJson('hi').properties['value']?.type).toBe('string');
    expect(inferFormSchemaFromJson(null).properties['value']?.type).toBe('string');
  });
});

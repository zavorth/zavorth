import type { FormFieldSchema, FormSchema } from './dynamic-form.types.js';

function schemaForValue(value: unknown, title: string): FormFieldSchema {
  if (typeof value === 'boolean') return { type: 'boolean', title };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { type: 'integer', title } : { type: 'number', title };
  }
  if (Array.isArray(value)) {
    const first = value.find((entry) => entry !== null && entry !== undefined);
    return {
      type: 'array',
      title,
      items: first !== undefined ? schemaForValue(first, 'Item') : { type: 'string', title: 'Item' },
    };
  }
  if (typeof value === 'object' && value !== null) {
    const properties: Record<string, FormFieldSchema> = {};
    for (const [key, entry] of Object.entries(value)) {
      properties[key] = schemaForValue(entry, key);
    }
    return { type: 'object', title, properties };
  }
  return { type: 'string', title };
}

/**
 * Infers a DynamicForm schema from live JSON (e.g. the raw config editor).
 * Round-trips: form edits serialize back to JSON handled by the existing
 * save flow, so inference never owns persistence.
 */
export function inferFormSchemaFromJson(value: unknown, title = 'Configuration'): FormSchema {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { title, properties: { value: schemaForValue(value, 'Value') } };
  }
  const properties: Record<string, FormFieldSchema> = {};
  for (const [key, entry] of Object.entries(value)) {
    properties[key] = schemaForValue(entry, key);
  }
  return { title, properties };
}

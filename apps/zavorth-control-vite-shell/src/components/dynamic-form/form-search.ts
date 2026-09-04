import type { FormFieldSchema } from './dynamic-form.types.js';

export function matchesFormSearch(key: string, schema: FormFieldSchema, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  const haystack = `${key} ${schema.title ?? ''} ${schema.description ?? ''}`.toLowerCase();
  return normalized.split(/\s+/).every((token) => haystack.includes(token));
}

export function filterPropertiesBySearch(
  properties: Readonly<Record<string, FormFieldSchema>>,
  query: string,
): Readonly<Record<string, FormFieldSchema>> {
  if (!query.trim()) return properties;
  const result: Record<string, FormFieldSchema> = {};
  for (const [key, schema] of Object.entries(properties)) {
    if (matchesFormSearch(key, schema, query)) result[key] = schema;
  }
  return result;
}

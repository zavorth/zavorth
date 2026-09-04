import type { FormFieldSchema, FormFieldType } from './dynamic-form.types.js';

export function getFieldType(schema: FormFieldSchema): FormFieldType {
  if (schema.enum && schema.enum.length > 0) return 'enum';
  return schema.type;
}

export function isObjectField(schema: FormFieldSchema): boolean {
  return getFieldType(schema) === 'object';
}

export function isArrayField(schema: FormFieldSchema): boolean {
  return getFieldType(schema) === 'array';
}

export function isScalarField(schema: FormFieldSchema): boolean {
  const type = getFieldType(schema);
  return type === 'string' || type === 'number' || type === 'integer' || type === 'boolean' || type === 'enum';
}

export function isAdvancedField(key: string, schema: FormFieldSchema, advancedPaths: ReadonlySet<string>): boolean {
  if (schema.advanced === true) return true;
  if (schema.advanced === false) return false;
  return advancedPaths.has(key);
}

export function isSensitiveField(key: string, schema: FormFieldSchema, sensitivePaths: ReadonlySet<string>): boolean {
  if (schema.sensitive === true) return true;
  if (schema.sensitive === false) return false;
  return sensitivePaths.has(key);
}

export function readFieldValue(root: Readonly<Record<string, unknown>>, key: string): unknown {
  return root[key];
}

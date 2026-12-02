import { asTrimmedString, isRecord } from './primitives';

export type FormFieldType = 'text' | 'number' | 'email' | 'tel' | 'url' | 'password';

const FORM_FIELD_TYPES = new Set<FormFieldType>([
  'text',
  'number',
  'email',
  'tel',
  'url',
  'password',
]);

/** One field of an interactive form. */
export interface FormField {
  readonly name: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly type: FormFieldType;
}

function parseFieldType(value: unknown): FormFieldType {
  return typeof value === 'string' && FORM_FIELD_TYPES.has(value as FormFieldType)
    ? (value as FormFieldType)
    : 'text';
}

/** Reads the fields of an interactive form. An entry without a name is dropped. */
export function parseFormFields(raw: unknown): FormField[] {
  if (!Array.isArray(raw)) return [];

  const fields: FormField[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const name = asTrimmedString(entry.name);
    if (!name) continue;

    const label = asTrimmedString(entry.label);
    const placeholder = asTrimmedString(entry.placeholder);
    fields.push({
      name,
      type: parseFieldType(entry.type),
      ...(label ? { label } : {}),
      ...(placeholder ? { placeholder } : {}),
    });
  }
  return fields;
}

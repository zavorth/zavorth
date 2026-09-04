import type { FormFieldSchema, FormUiHints } from './dynamic-form.types.js';
import { isAdvancedField } from './form-schema.js';

export interface TierSplit {
  readonly common: ReadonlyArray<{ key: string; schema: FormFieldSchema }>;
  readonly advanced: ReadonlyArray<{ key: string; schema: FormFieldSchema }>;
}

export function splitSchemaByTier(
  properties: Readonly<Record<string, FormFieldSchema>>,
  uiHints?: FormUiHints,
): TierSplit {
  const advancedPaths = new Set(uiHints?.advancedPaths ?? []);
  const common: Array<{ key: string; schema: FormFieldSchema }> = [];
  const advanced: Array<{ key: string; schema: FormFieldSchema }> = [];
  for (const [key, schema] of Object.entries(properties)) {
    if (isAdvancedField(key, schema, advancedPaths)) advanced.push({ key, schema });
    else common.push({ key, schema });
  }
  return { common, advanced };
}

/**
 * Typed argument coercion for extracted (emulated) tool calls.
 *
 * Models that cannot call tools natively serialize arguments loosely: numbers
 * arrive as "5", booleans as "true", arrays as JSON strings. This module
 * coerces argument values to the types declared by the tool's parameter
 * schema before execution sees them, and reports what it could not coerce or
 * what the schema rejects ÔÇö never silently rewriting into a phantom shape.
 */

import type { ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { logger } from '../../../../../logger.js';

export type ToolParametersSchema = ToolDefinition['parameters'];

export interface ToolArgumentCoercionResult {
  readonly parameters: Record<string, unknown>;
  /** Paths whose value type was adjusted (e.g. 'limit' from "5" to 5). */
  readonly coercedFields: readonly string[];
  /** Schema-level problems that coercion could not resolve. */
  readonly schemaViolations: readonly string[];
}

function coerceScalar(value: unknown, declaredType: string): { value: unknown; coerced: boolean } {
  switch (declaredType) {
    case 'number':
    case 'integer': {
      if (typeof value === 'number' && Number.isFinite(value)) {
        return { value, coerced: false };
      }
      if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
          return { value: parsed, coerced: true };
        }
      }
      return { value, coerced: false };
    }
    case 'boolean': {
      if (typeof value === 'boolean') {
        return { value, coerced: false };
      }
      if (typeof value === 'string') {
        const lowered = value.trim().toLowerCase();
        if (lowered === 'true') return { value: true, coerced: true };
        if (lowered === 'false') return { value: false, coerced: true };
      }
      return { value, coerced: false };
    }
    case 'array': {
      if (Array.isArray(value)) {
        return { value, coerced: false };
      }
      if (typeof value === 'string') {
        try {
          const parsed = JSON.parse(value) as unknown;
          if (Array.isArray(parsed)) {
            return { value: parsed, coerced: true };
          }
        } catch (error) { logger.debug('Not a JSON array string; keep the raw value and report downstream.', error); }
      }
      return { value, coerced: false };
    }
    case 'object': {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return { value, coerced: false };
      }
      if (typeof value === 'string') {
        try {
          const parsed = JSON.parse(value) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return { value: parsed, coerced: true };
          }
        } catch (error) { logger.debug('Not a JSON object string; keep the raw value and report downstream.', error); }
      }
      return { value, coerced: false };
    }
    case 'string': {
      if (typeof value === 'string') {
        return { value, coerced: false };
      }
      if (typeof value === 'number' || typeof value === 'boolean') {
        return { value: String(value), coerced: true };
      }
      return { value, coerced: false };
    }
    default:
      return { value, coerced: false };
  }
}

function matchesDeclaredType(value: unknown, declaredType: string): boolean {
  switch (declaredType) {
    case 'number':
    case 'integer':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    default:
      return true;
  }
}

export function coerceToolArguments(
  parameters: Record<string, unknown>,
  schema: ToolParametersSchema,
): ToolArgumentCoercionResult {
  const coercedFields: string[] = [];
  const schemaViolations: string[] = [];
  const next: Record<string, unknown> = { ...parameters };

  for (const [field, definition] of Object.entries(schema.properties || {})) {
    if (!(field in next)) {
      continue;
    }
    const current = next[field];
    const declared = String(definition?.type || '').toLowerCase();
    if (!declared) {
      continue;
    }
    const coerced = coerceScalar(current, declared);
    if (coerced.coerced) {
      next[field] = coerced.value;
      coercedFields.push(field);
    }
    if (!matchesDeclaredType(next[field], declared)) {
      schemaViolations.push(`wrong type not coercible: ${field} (expected ${declared})`);
      continue;
    }
    if (definition.enum && definition.enum.length > 0 && !definition.enum.includes(String(next[field]))) {
      schemaViolations.push(`not in enum: ${field}`);
    }
  }

  for (const requiredField of schema.required || []) {
    if (!(requiredField in next) || next[requiredField] === undefined) {
      schemaViolations.push(`missing required: ${requiredField}`);
    }
  }

  return { parameters: next, coercedFields, schemaViolations };
}

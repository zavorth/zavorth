import type { FormFieldSchema } from './dynamic-form.types.js';

export interface FieldViolation {
  readonly path: string;
  readonly message: string;
}

export function validateFieldValue(path: string, schema: FormFieldSchema, value: unknown): readonly FieldViolation[] {
  const violations: FieldViolation[] = [];
  if (value === undefined || value === null || value === '') {
    if (schema.required === true) violations.push({ path, message: 'required' });
    return violations;
  }
  switch (schema.type) {
    case 'string': {
      if (typeof value !== 'string') {
        violations.push({ path, message: 'expected-string' });
        return violations;
      }
      if (schema.minLength !== undefined && value.length < schema.minLength) {
        violations.push({ path, message: `min-length:${schema.minLength}` });
      }
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        violations.push({ path, message: `max-length:${schema.maxLength}` });
      }
      if (schema.pattern) {
        try {
          if (!new RegExp(schema.pattern).test(value)) violations.push({ path, message: 'pattern-mismatch' });
        } catch {
          violations.push({ path, message: 'invalid-pattern' });
        }
      }
      return violations;
    }
    case 'number':
    case 'integer': {
      const numeric = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(numeric)) {
        violations.push({ path, message: 'expected-number' });
        return violations;
      }
      if (schema.type === 'integer' && !Number.isInteger(numeric)) violations.push({ path, message: 'expected-integer' });
      if (schema.minimum !== undefined && numeric < schema.minimum) violations.push({ path, message: `min:${schema.minimum}` });
      if (schema.maximum !== undefined && numeric > schema.maximum) violations.push({ path, message: `max:${schema.maximum}` });
      return violations;
    }
    case 'boolean': {
      if (typeof value !== 'boolean') violations.push({ path, message: 'expected-boolean' });
      return violations;
    }
    case 'enum': {
      const allowed = schema.enum ?? [];
      if (!allowed.includes(String(value))) violations.push({ path, message: 'invalid-option' });
      return violations;
    }
    case 'array': {
      if (!Array.isArray(value)) {
        violations.push({ path, message: 'expected-array' });
        return violations;
      }
      return violations;
    }
    case 'object':
    case 'json': {
      if (typeof value !== 'object') violations.push({ path, message: 'expected-object' });
      return violations;
    }
  }
}

/**
 * Structured output boundary (certification limitation #4). When a canonical
 * request carries a `responseFormat`, the model answer is parsed at this single
 * boundary through the centralized JSON repair service and minimally validated
 * against the declared JSON Schema. Native or repaired, the loop receives the
 * same contract: parseable, schema-shaped content, `metadata.repaired` set when
 * a repair pass was needed, and a `structuredOutput` diagnostic. Unparseable
 * output surfaces as a `malformed_response` failure — never a silent non-JSON.
 */

import { ZavorthJsonSchemaRepairService } from './repair/ZavorthJsonSchemaRepairService.js';
// Deep imports (not the model barrel): the barrel pulls the metadata mapper,
// which loads the provider factory and its decorators — a cycle the broker
// (importing this boundary) must not re-enter at module-init time.
import {
  RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
  RuntimeModelFailureError,
} from '../../../../contracts/runtime/model/RuntimeFailureTaxonomy.js';
import type { ResponseFormat } from '../../../../contracts/runtime/model/NormalizedModelRequest.js';

export type StructuredOutputValidation = {
  ok: boolean;
  repaired: boolean;
  /** Parsed, schema-shaped value when ok. */
  value?: unknown;
  /** Text the value was parsed from (trimmed original or repaired form). */
  normalizedText: string;
  /** Structural violations when ok is false. */
  errors: string[];
};

function matchesType(value: unknown, type: string | undefined): boolean {
  if (!type) return true;
  switch (type) {
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    case 'array':
      return Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'null':
      return value === null;
    default:
      return true;
  }
}

function validateAgainstSchema(value: unknown, schema: Record<string, unknown>, pathLabel: string, errors: string[]): void {
  const type = schema.type;
  if (typeof type === 'string' && !matchesType(value, type)) {
    errors.push(`${pathLabel}: expected type "${type}"`);
    return;
  }
  const enumValues = Array.isArray(schema.enum) ? schema.enum : null;
  if (enumValues && !enumValues.some((option: unknown) => option === value)) {
    errors.push(`${pathLabel}: value not in enum`);
  }
  if (typeof type === 'string' ? type === 'object' : Array.isArray(type) && type.includes('object')) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      const required = Array.isArray(schema.required) ? schema.required as string[] : [];
      for (const key of required) {
        if (!(key in record)) {
          errors.push(`${pathLabel}.${key}: required property missing`);
        }
      }
      const properties = schema.properties as Record<string, unknown> | undefined;
      if (properties) {
        for (const [key, childSchema] of Object.entries(properties)) {
          if (key in record && childSchema && typeof childSchema === 'object') {
            validateAgainstSchema(record[key], childSchema as Record<string, unknown>, `${pathLabel}.${key}`, errors);
          }
        }
      }
    }
  }
  if (Array.isArray(value) && schema.items && typeof schema.items === 'object') {
    value.slice(0, 25).forEach((item, index) => {
      validateAgainstSchema(item, schema.items as Record<string, unknown>, `${pathLabel}[${index}]`, errors);
    });
  }
}

export class StructuredOutputBoundary {
  constructor(private readonly repairService = new ZavorthJsonSchemaRepairService()) {}

  /**
   * Parse + repair + validate content against the response format. Throws a
   * canonical `malformed_response` failure when even repair cannot produce
   * schema-shaped content.
   */
  public validate(input: {
    content: string | null;
    responseFormat: ResponseFormat;
    providerId: string;
    modelId: string;
  }): StructuredOutputValidation {
    const raw = String(input.content ?? '');
    const repair = this.repairService.parseSafe<unknown>(raw);
    if (!repair.success || repair.data === undefined) {
      throw new RuntimeModelFailureError({
        failureClass: 'malformed_response',
        message: `The provider reply was not valid JSON for the requested ${input.responseFormat.name || 'response'} schema${repair.errorMessage ? `: ${repair.errorMessage}` : ''}.`,
        providerId: input.providerId,
        modelId: input.modelId,
        protocol: 'custom',
        cause: repair.errorMessage,
        contractVersion: RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
      });
    }
    const errors: string[] = [];
    validateAgainstSchema(repair.data, input.responseFormat.jsonSchema ?? {}, '$', errors);
    if (errors.length > 0) {
      throw new RuntimeModelFailureError({
        failureClass: 'malformed_response',
        message: `The provider reply did not satisfy the requested ${input.responseFormat.name || 'response'} schema: ${errors.slice(0, 5).join('; ')}`,
        providerId: input.providerId,
        modelId: input.modelId,
        protocol: 'custom',
        contractVersion: RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
      });
    }
    return { ok: true, repaired: repair.repaired, value: repair.data, normalizedText: repair.repairedText, errors };
  }
}

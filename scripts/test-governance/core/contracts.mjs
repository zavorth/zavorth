import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export class ContractValidationError extends Error {
  constructor(contract, details) {
    super(`Invalid ${contract}: ${details.join('; ')}`);
    this.name = 'ContractValidationError';
    this.contract = contract;
    this.details = details;
  }
}

export function assertBoundedJson(value, { maxDepth = 64, maxNodes = 250000 } = {}) {
  const stack = [{ value, depth: 0 }];
  let nodes = 0;
  while (stack.length > 0) {
    const current = stack.pop();
    nodes += 1;
    if (nodes > maxNodes || current.depth > maxDepth) {
      throw new Error('JSON input exceeds the configured depth or node limits.');
    }
    if (!current.value || typeof current.value !== 'object') {
      continue;
    }
    if (Array.isArray(current.value)) {
      for (const entry of current.value) {
        stack.push({ value: entry, depth: current.depth + 1 });
      }
      continue;
    }
    const prototype = Object.getPrototypeOf(current.value);
    if (prototype !== null && Object.getPrototypeOf(prototype) !== null) {
      throw new Error('JSON input must contain only plain objects.');
    }
    for (const [key, entry] of Object.entries(current.value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`Forbidden JSON property: ${key}.`);
      }
      stack.push({ value: entry, depth: current.depth + 1 });
    }
  }
}

export function createContractValidator(schemas) {
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
  addFormats(ajv);
  for (const schema of Object.values(schemas)) {
    ajv.addSchema(schema);
  }
  const validators = new Map(
    Object.entries(schemas).map(([name, schema]) => [name, ajv.getSchema(schema.$id)]),
  );

  return {
    validate(name, value) {
      assertBoundedJson(value);
      const validate = validators.get(name);
      if (!validate) {
        throw new Error(`Unknown governance contract: ${name}.`);
      }
      if (!validate(value)) {
        const details = (validate.errors || []).slice(0, 10).map((error) => {
          const location = error.instancePath || '/';
          return `${location} ${error.message || 'is invalid'}`;
        });
        throw new ContractValidationError(name, details);
      }
      return value;
    },
  };
}

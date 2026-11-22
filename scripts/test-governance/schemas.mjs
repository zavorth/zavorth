import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContractValidator } from './core/contracts.mjs';

const moduleRoot = path.dirname(fileURLToPath(import.meta.url));
export const governanceRoot = path.resolve(moduleRoot, '..', '..');
const schemaRoot = path.join(governanceRoot, 'contracts', 'test-governance');

function readSchema(name) {
  return JSON.parse(fs.readFileSync(path.join(schemaRoot, `${name}.schema.json`), 'utf8'));
}

export function loadGovernanceSchemas() {
  return {
    executionReport: readSchema('execution-report.v2'),
    history: readSchema('history.v1'),
    analysis: readSchema('analysis.v1'),
    policy: readSchema('policy.v1'),
    groups: readSchema('test-groups.v1'),
    desktopCanary: readSchema('desktop-canary.v1'),
    desktopInventory: readSchema('desktop-inventory.v1'),
  };
}

export function loadGovernanceValidator() {
  return createContractValidator(loadGovernanceSchemas());
}

export function readGovernanceConfig(relativePath, contract, validator = loadGovernanceValidator()) {
  const value = JSON.parse(fs.readFileSync(path.join(governanceRoot, relativePath), 'utf8'));
  validator.validate(contract, value);
  return value;
}

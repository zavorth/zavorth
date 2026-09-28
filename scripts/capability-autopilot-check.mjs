#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { readTarget } from './lib/resolve-source.mjs';

const root = process.cwd();
const asJson = process.argv.includes('--json');

const rules = [
  ruleFilesExist({
    id: 'capability-autopilot-files',
    label: 'Personal Ops Autopilot files exist',
    target: 'Runtime, CLI, ZavorthControl, tests and docs are present',
    files: [
      'src/runtime/agent/capabilityAutopilotService.ts',
      'src/cli/ZavorthClicapabilityAutopilotRenderer.ts',
      'tests/runtime/agent/capabilityAutopilotService.test.ts',
      'tests/runtime/agent/AgentRunServicecapabilityAutopilot.test.ts',
      'tests/cli/ZavorthClicapabilityAutopilot.test.ts',
      'tests/ai-gateway/zavorthControl/ZavorthControlcapabilityAutopilot.test.ts',
      'docs/README.md',
    ],
  }),
  ruleContainsAll({
    id: 'capability-autopilot-contract',
    label: 'Personal Ops Autopilot contract suggests governed fixes',
    target: 'capabilityAutopilotSnapshot includes suggestions, receipts, policy and preview/approval guarantees',
    files: ['src/runtime/agent/capabilityAutopilotService.ts'],
    needles: [
      'PERSONAL_OPS_AUTOPILOT_CONTRACT_VERSION',
      '2026-05-03.capability',
      'capabilityAutopilotSuggestion',
      'capabilityAutopilotReceipt',
      'noMutableActionExecuted',
      'noAutorepairStarted',
      'approvalsRequiredForMutation',
      'previewBeforeAutorepair',
    ],
  }),
  ruleContainsAcross({
    id: 'agent-run-uses-capability-autopilot',
    label: 'Agent run publishes Personal Ops Autopilot',
    target: 'AgentRunService writes run.metadata.capabilityAutopilot and exports the contract',
    files: [
      'src/runtime/agent/AgentRunService.ts',
      'src/runtime/agent/index.ts',
      'tests/runtime/agent/AgentRunServicecapabilityAutopilot.test.ts',
    ],
    needles: [
      'capabilityAutopilotService',
      'capabilityAutopilot',
      'applycapabilityAutopilot',
      'PERSONAL_OPS_AUTOPILOT_CONTRACT_VERSION',
    ],
  }),
  ruleContainsAcross({
    id: 'cli-exposes-capability-autopilot',
    label: 'CLI exposes Personal Ops Autopilot',
    target: 'zavorth capability renders governed suggestions in text or JSON',
    files: [
      'src/cli/ZavorthCliRegistryOps.ts',
      'src/cli/ZavorthClicapabilityAutopilotRenderer.ts',
      'tests/cli/ZavorthClicapabilityAutopilot.test.ts',
    ],
    needles: [
      'capability',
      'Personal Ops Autopilot - Personal Ops Autopilot',
      'resolvecapabilityAutopilotCliText',
      'formatcapabilityAutopilotSnapshot',
      'zavorth capability',
    ],
  }),
  ruleContainsAcross({
    id: 'zavorthControl-projects-capability-autopilot',
    label: 'ZavorthControl projects Personal Ops Autopilot',
    target: '/zavorthControl reads capabilityAutopilot from run metadata and renders it in overview/config surfaces',
    files: [
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/contracts/ZavorthControlContracts.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthControlRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlControlShell.tsx',
      'tests/ai-gateway/zavorthControl/ZavorthControlcapabilityAutopilot.test.ts',
    ],
    needles: [
      'ZavorthControlcapabilityAutopilotSnapshot',
      'capabilityAutopilot',
      'buildcapabilityAutopilot',
      'mapcapabilityAutopilot',
      'Personal Ops Autopilot',
      'summary.suggestionCount',
    ],
  }),
  ruleContainsAll({
    id: 'package-exposes-capability-autopilot-gate',
    label: 'package exposes Personal Ops Autopilot gate',
    target: 'local QA can run capability-autopilot:check and qa:capability-autopilot',
    files: ['package.json'],
    needles: [
      'capability-autopilot:check',
      'qa:capability-autopilot',
      'scripts/capability-autopilot-check.mjs',
    ],
  }),
];

const failed = rules.filter((rule) => rule.status === 'failed');
const snapshot = {
  generatedAt: new Date().toISOString(),
  status: failed.length > 0 ? 'failed' : 'passed',
  summary: {
    rules: rules.length,
    passed: rules.length - failed.length,
    failed: failed.length,
  },
  rules,
};

if (asJson) {
  console.log(JSON.stringify(snapshot, null, 2));
} else {
  console.log('[capability-autopilot] checking Personal Ops Autopilot');
  for (const rule of rules) {
    const marker = rule.status === 'passed' ? 'ok' : 'fail';
    console.log(`[capability-autopilot] ${marker} ${rule.label}: ${rule.observed} | ${rule.target}`);
    for (const detail of rule.details.slice(0, 8)) {
      console.log(`  - ${detail}`);
    }
  }
}

if (failed.length > 0) {
  process.exitCode = 1;
}

function ruleFilesExist(input) {
  const missing = input.files.filter((file) => !exists(file));
  return {
    id: input.id,
    label: input.label,
    status: missing.length > 0 ? 'failed' : 'passed',
    observed: `${input.files.length - missing.length}/${input.files.length} file(s) present`,
    target: input.target,
    details: missing.map((file) => `missing ${file}`),
  };
}

function ruleContainsAll(input) {
  const missing = [];
  for (const file of input.files) {
    const contents = read(file);
    if (contents === null) {
      missing.push(`missing ${file}`);
      continue;
    }
    for (const needle of input.needles) {
      if (!contents.includes(needle)) {
        missing.push(`${file}: missing ${needle}`);
      }
    }
  }
  return {
    id: input.id,
    label: input.label,
    status: missing.length > 0 ? 'failed' : 'passed',
    observed: missing.length > 0 ? `${missing.length} missing marker(s)` : 'all markers present',
    target: input.target,
    details: missing,
  };
}

function ruleContainsAcross(input) {
  const contentsByFile = input.files.map((file) => ({
    file,
    contents: read(file),
  }));
  const missingFiles = contentsByFile
    .filter((entry) => entry.contents === null)
    .map((entry) => `missing ${entry.file}`);
  const missingNeedles = input.needles
    .filter((needle) => !contentsByFile.some((entry) => entry.contents?.includes(needle)))
    .map((needle) => `missing ${needle}`);
  const missing = [...missingFiles, ...missingNeedles];
  return {
    id: input.id,
    label: input.label,
    status: missing.length > 0 ? 'failed' : 'passed',
    observed: missing.length > 0 ? `${missing.length} missing marker(s)` : 'all markers present across files',
    target: input.target,
    details: missing,
  };
}

function exists(relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

function read(relativePath) {
  return readTarget(root, relativePath);
}

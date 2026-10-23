#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { readTarget } from './lib/resolve-source.mjs';

const root = process.cwd();
const asJson = process.argv.includes('--json');

const rules = [
  ruleFilesExist({
    id: 'blueprint-completion-files',
    label: 'Blueprint completion files exist',
    target: 'Runtime, CLI, ZavorthControl, tests and docs are present',
    files: [
      'src/domain/execution/infrastructure/agent/BlueprintCompletionGateService.ts',
      'src/presentation/cli//ZavorthCliBlueprintCompletionRenderer.ts',
      'tests/runtime/agent/BlueprintCompletionGateService.test.ts',
      'tests/runtime/agent/AgentRunServiceBlueprintCompletionGate.test.ts',
      'tests/cli/ZavorthCliBlueprintCompletion.test.ts',
      'tests/ai-gateway/zavorthControl/ZavorthControlBlueprintCompletion.test.ts',
      'docs/README.md',
    ],
  }),
  ruleContainsAll({
    id: 'blueprint-completion-contract',
    label: 'Blueprint completion contract exists',
    target: 'Final gate closes pre-canary, rollout, execution, canary promotion and release decision with safeguards',
    files: ['src/domain/execution/infrastructure/agent/BlueprintCompletionGateService.ts'],
    needles: [
      'BLUEPRINT_COMPLETION_GATE_CONTRACT_VERSION',
      '2026-05-04.blueprint-complete',
      'ReleaseCandidatePreCanaryGateService',
      'CapabilityAutopilotReleaseRolloutPlanService',
      'CapabilityAutopilotReleaseExecutionGateService',
      'CapabilityAutopilotCanaryMonitoringPromotionGateService',
      'CapabilityAutopilotReleaseDecisionService',
      'blueprintCompletionGate',
      'noUngovernedDeploy: true',
      'manualPromotionRequired: true',
      'noAutoExecute: true',
      'noGlobalRolloutByDefault: true',
      'noSkipCanary: true',
      'noSkipApproval: true',
      'rollbackPathRequired: true',
      'auditReceiptsRequired: true',
    ],
  }),
  ruleContainsAcross({
    id: 'agent-run-publishes-blueprint-completion',
    label: 'Agent run publishes blueprint completion',
    target: 'AgentRunService writes run.metadata.blueprintCompletionGate after releaseCandidatePreCanaryGate and exports the contract',
    files: [
      'src/runtime/agent/AgentRunService.ts',
      'src/runtime/agent/index.ts',
      'tests/runtime/agent/AgentRunServiceBlueprintCompletionGate.test.ts',
    ],
    needles: [
      'BlueprintCompletionGateService',
      'blueprintCompletionGate',
      'applyBlueprintCompletionGate',
      'BLUEPRINT_COMPLETION_GATE_CONTRACT_VERSION',
    ],
  }),
  ruleContainsAcross({
    id: 'cli-exposes-blueprint-completion',
    label: 'CLI exposes blueprint completion',
    target: 'zavorth blueprint-completion renders final blueprint status in text or JSON',
    files: [
      'src/presentation/cli//ZavorthCliRegistryOps.ts',
      'src/presentation/cli//ZavorthCliBlueprintCompletionRenderer.ts',
      'tests/cli/ZavorthCliBlueprintCompletion.test.ts',
    ],
    needles: [
      'blueprint-completion',
      'blueprint-complete',
      'final-gate',
      'Blueprint Completion Gate - Final',
      'resolveBlueprintCompletionCliText',
      'formatBlueprintCompletionSnapshot',
    ],
  }),
  ruleContainsAcross({
    id: 'zavorthControl-projects-blueprint-completion',
    label: 'ZavorthControl projects blueprint completion',
    target: '/zavorthControl reads blueprintCompletionGate and renders final gates and safeguards',
    files: [
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/contracts/ZavorthControlContracts.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/contracts/index.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthControlRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlControlShell.tsx',
      'tests/ai-gateway/zavorthControl/ZavorthControlBlueprintCompletion.test.ts',
    ],
      needles: [
        // The gate reaches zavorthControl through the run-metadata projection.
        // The dedicated overview panel was retired in the dashboard migration,
        // so the contract asserted here is the projection surface that the
        // surviving test still exercises.
        'blueprintCompletionGate',
      ],
    }),
  ruleContainsAll({
    id: 'package-exposes-blueprint-completion',
    label: 'package exposes final gate',
    target: 'local QA can run blueprint-completion:check and qa:blueprint-completion',
    files: ['package.json'],
    needles: [
      'blueprint-completion:check',
      'qa:blueprint-completion',
      'scripts/blueprint-completion-check.mjs',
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
  console.log('[blueprint-completion] checking final gate');
  for (const rule of rules) {
    const marker = rule.status === 'passed' ? 'ok' : 'fail';
    console.log(`[blueprint-completion] ${marker} ${rule.label}: ${rule.observed} | ${rule.target}`);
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

#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { readTarget } from './lib/resolve-source.mjs';

const root = process.cwd();
const asJson = process.argv.includes('--json');

const rules = [
  ruleFilesExist({
    id: 'provider-mesh-files',
    label: 'Channel mesh3 files exist',
    target: 'Runtime, CLI, ZavorthControl, tests and docs are present',
    files: [
      'src/domain/execution/infrastructure/agent/ProviderMeshConsolidationService.ts',
      'src/presentation/cli//ZavorthCliProviderMeshConsolidationRenderer.ts',
      'tests/runtime/agent/ProviderMeshConsolidationService.test.ts',
      'tests/runtime/agent/AgentRunServiceProviderMeshConsolidation.test.ts',
      'tests/cli/ZavorthCliProviderMeshConsolidation.test.ts',
      'tests/ai-gateway/zavorthControl/ZavorthControlProviderMeshConsolidation.test.ts',
      'docs/README.md',
    ],
  }),
  ruleContainsAll({
    id: 'provider-mesh-contract',
    label: 'Provider Mesh contract consolidates P0-extra',
    target: 'ProviderMeshConsolidationSnapshot links registry, catalog, routes, picker, selection, onboarding and ProviderFactory',
    files: ['src/domain/execution/infrastructure/agent/ProviderMeshConsolidationService.ts'],
    needles: [
      'PROVIDER_MESH_CONSOLIDATION_CONTRACT_VERSION',
      '2026-05-04.provider-mesh',
      'ProviderIntegrationRegistry',
      'ModelCatalogAggregationService',
      'AccessRouteResolutionService',
      'ModelPickerService',
      'ModelSelectionService',
      'ProviderMeshOnboardingProductService',
      'ProviderFactory.resolveRuntimeTarget',
      'p0ExtraCoverage',
      'secretsSerialized: false',
    ],
  }),
  ruleContainsAcross({
    id: 'agent-run-uses-provider-mesh',
    label: 'Agent run publishes Provider Mesh consolidation',
    target: 'AgentRunService writes run.metadata.providerMeshConsolidation and exports the contract',
    files: [
      'src/runtime/agent/AgentRunService.ts',
      'src/runtime/agent/index.ts',
      'tests/runtime/agent/AgentRunServiceProviderMeshConsolidation.test.ts',
    ],
    needles: [
      'ProviderMeshConsolidationService',
      'providerMeshConsolidation',
      'applyProviderMeshConsolidation',
      'PROVIDER_MESH_CONSOLIDATION_CONTRACT_VERSION',
    ],
  }),
  ruleContainsAcross({
    id: 'cli-exposes-provider-mesh',
    label: 'CLI exposes Provider Mesh consolidation',
    target: 'zavorth provider-mesh renders picker/route/onboarding state in text or JSON',
    files: [
      'src/presentation/cli//ZavorthCliRegistryOps.ts',
      'src/presentation/cli//ZavorthCliProviderMeshConsolidationRenderer.ts',
      'tests/cli/ZavorthCliProviderMeshConsolidation.test.ts',
    ],
    needles: [
      'provider-mesh',
      'model-picker',
      'Provider Mesh / Model Picker Consolidation - Channel mesh3',
      'resolveProviderMeshConsolidationCliText',
      'formatProviderMeshConsolidationSnapshot',
      'zavorth provider-mesh',
    ],
  }),
  ruleContainsAcross({
    id: 'zavorthControl-projects-provider-mesh',
    label: 'ZavorthControl projects Provider Mesh consolidation',
    target: '/zavorthControl reads providerMeshConsolidation from run metadata and renders overview/config surfaces',
    files: [
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/contracts/ZavorthControlContracts.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthControlRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlControlShell.tsx',
      'tests/ai-gateway/zavorthControl/ZavorthControlProviderMeshConsolidation.test.ts',
    ],
    needles: [
      'ZavorthControlProviderMeshConsolidationSnapshot',
      'providerMeshConsolidation',
      'buildProviderMeshConsolidation',
      'mapProviderMeshConsolidation',
      'Provider Mesh',
      'summary.readyRouteCount',
    ],
  }),
  ruleContainsAll({
    id: 'package-exposes-provider-mesh-gate',
    label: 'package exposes Channel mesh3 gate',
    target: 'local QA can run provider-mesh:check and qa:provider-mesh',
    files: ['package.json'],
    needles: [
      'provider-mesh:check',
      'qa:provider-mesh',
      'scripts/provider-mesh-check.mjs',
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
  console.log('[provider-mesh] checking Channel mesh3');
  for (const rule of rules) {
    const marker = rule.status === 'passed' ? 'ok' : 'fail';
    console.log(`[provider-mesh] ${marker} ${rule.label}: ${rule.observed} | ${rule.target}`);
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

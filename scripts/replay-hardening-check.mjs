#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { readTarget } from './lib/resolve-source.mjs';

const root = process.cwd();
const asJson = process.argv.includes('--json');

const rules = [
  ruleFilesExist({
    id: 'replay-hardening-files',
    label: 'Channel mesh5 files exist',
    target: 'Runtime, CLI, ZavorthControl, tests and docs are present',
    files: [
      'src/runtime/agent/RunArtifactReceiptReplayService.ts',
      'src/presentation/cli//ZavorthCliRunArtifactReceiptReplayRenderer.ts',
      'tests/runtime/agent/RunArtifactReceiptReplayService.test.ts',
      'tests/runtime/agent/AgentRunServiceRunArtifactReceiptReplay.test.ts',
      'tests/cli/ZavorthCliRunArtifactReceiptReplay.test.ts',
      'tests/ai-gateway/zavorthControl/ZavorthControlRunArtifactReceiptReplay.test.ts',
      'docs/README.md',
    ],
  }),
  ruleContainsAll({
    id: 'replay-hardening-contract',
    label: 'Replay contract consolidates run, artifacts and receipts',
    target: 'RunArtifactReceiptReplaySnapshot links RunObservatory, ArtifactMemory, MemoryWithReceipts and Capability Negotiation-44 feature receipts',
    files: ['src/runtime/agent/RunArtifactReceiptReplayService.ts'],
    needles: [
      'RUN_ARTIFACT_RECEIPT_REPLAY_CONTRACT_VERSION',
      '2026-05-04.receipt-replay',
      'queryUniversalAgentRuns',
      'artifactMemory',
      'memoryWithReceipts',
      'universalIntentTrustEnforcement',
      'providerMeshConsolidation',
      'replayUsesReceiptsOnly',
      'secretsSerialized: false',
    ],
  }),
  ruleContainsAcross({
    id: 'agent-run-uses-replay-hardening',
    label: 'Agent run publishes replay hardening',
    target: 'AgentRunService writes runArtifactReceiptReplay after artifact/memory snapshots and exports the contract',
    files: [
      'src/runtime/agent/AgentRunService.ts',
      'src/runtime/agent/index.ts',
      'tests/runtime/agent/AgentRunServiceRunArtifactReceiptReplay.test.ts',
    ],
    needles: [
      'RunArtifactReceiptReplayService',
      'runArtifactReceiptReplay',
      'applyRunArtifactReceiptReplay',
      'RUN_ARTIFACT_RECEIPT_REPLAY_CONTRACT_VERSION',
    ],
  }),
  ruleContainsAcross({
    id: 'cli-exposes-replay-hardening',
    label: 'CLI exposes replay hardening',
    target: 'zavorth replay renders frames, artifacts and receipts in text or JSON',
    files: [
      'src/presentation/cli//ZavorthCliRegistryOps.ts',
      'src/presentation/cli//ZavorthCliRunArtifactReceiptReplayRenderer.ts',
      'tests/cli/ZavorthCliRunArtifactReceiptReplay.test.ts',
    ],
    needles: [
      'replay',
      'artifact-replay',
      'Run / Artifact / Receipt Replay Hardening - Channel mesh5',
      'resolveRunArtifactReceiptReplayCliText',
      'formatRunArtifactReceiptReplaySnapshot',
      'zavorth replay',
    ],
  }),
  ruleContainsAcross({
    id: 'zavorthControl-projects-replay-hardening',
    label: 'ZavorthControl projects replay hardening',
    target: '/zavorthControl reads runArtifactReceiptReplay and renders overview/docs surfaces',
    files: [
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/contracts/ZavorthControlContracts.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthControlRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlControlShell.tsx',
      'tests/ai-gateway/zavorthControl/ZavorthControlRunArtifactReceiptReplay.test.ts',
    ],
    needles: [
      'ZavorthControlRunArtifactReceiptReplaySnapshot',
      'runArtifactReceiptReplay',
      'buildRunArtifactReceiptReplay',
      'mapRunArtifactReceiptReplay',
      'Replay Hardening',
      'summary.frameCount',
    ],
  }),
  ruleContainsAll({
    id: 'package-exposes-replay-hardening-gate',
    label: 'package exposes Channel mesh5 gate',
    target: 'local QA can run replay-hardening:check and qa:replay-hardening',
    files: ['package.json'],
    needles: [
      'replay-hardening:check',
      'qa:replay-hardening',
      'scripts/replay-hardening-check.mjs',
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
  console.log('[replay-hardening] checking Channel mesh5');
  for (const rule of rules) {
    const marker = rule.status === 'passed' ? 'ok' : 'fail';
    console.log(`[replay-hardening] ${marker} ${rule.label}: ${rule.observed} | ${rule.target}`);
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

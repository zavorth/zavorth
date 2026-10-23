#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { readTarget } from './lib/resolve-source.mjs';

const root = process.cwd();
const asJson = process.argv.includes('--json');

const rules = [
  ruleFilesExist({
    id: 'public-sync-files',
    label: 'Channel mesh9 files exist',
    target: 'Runtime, CLI, ZavorthControl, tests and docs are present',
    files: [
      'src/domain/execution/infrastructure/agent/PublicSiteDocsDemoSyncService.ts',
      'src/presentation/cli//ZavorthCliPublicSiteDocsDemoSyncRenderer.ts',
      'tests/runtime/agent/PublicSiteDocsDemoSyncService.test.ts',
      'tests/runtime/agent/AgentRunServicePublicSiteDocsDemoSync.test.ts',
      'tests/cli/ZavorthCliPublicSiteDocsDemoSync.test.ts',
      'tests/ai-gateway/zavorthControl/ZavorthControlPublicSiteDocsDemoSync.test.ts',
      'docs/README.md',
    ],
  }),
  ruleContainsAll({
    id: 'public-sync-contract',
    label: 'Public Site Docs Demo Sync contract exists',
    target: 'PublicSiteDocsDemoSyncService links release path, website, docs, demo and release bundle without public side effects',
    files: ['src/domain/execution/infrastructure/agent/PublicSiteDocsDemoSyncService.ts'],
    needles: [
      'PUBLIC_SITE_DOCS_DEMO_SYNC_CONTRACT_VERSION',
      '2026-05-04.docs-demo',
      'ReleaseInstallerRollbackPathService',
      'WebsitePublicContractService',
      'PublicDemoContractService',
      'PublicDocsRecipesService',
      'PublicReleaseBundleContractService',
      'publicSiteDocsDemoSync',
      'noWebsiteBuildExecuted: true',
      'noPublicDeployExecuted: true',
      'noDemoLiveExecution: true',
      'noStableClaimPublished: true',
      'canAnnounceStable: false',
    ],
  }),
  ruleContainsAcross({
    id: 'agent-run-publishes-public-sync',
    label: 'Agent run publishes public sync',
    target: 'AgentRunService writes run.metadata.publicSiteDocsDemoSync after Release Installer Rollback Path and exports the contract',
    files: [
      'src/runtime/agent/AgentRunService.ts',
      'src/runtime/agent/index.ts',
      'tests/runtime/agent/AgentRunServicePublicSiteDocsDemoSync.test.ts',
    ],
    needles: [
      'PublicSiteDocsDemoSyncService',
      'publicSiteDocsDemoSync',
      'applyPublicSiteDocsDemoSync',
      'PUBLIC_SITE_DOCS_DEMO_SYNC_CONTRACT_VERSION',
    ],
  }),
  ruleContainsAcross({
    id: 'cli-exposes-public-sync',
    label: 'CLI exposes public sync',
    target: 'zavorth public-sync renders website, docs, demo and release sync in text or JSON',
    files: [
      'src/presentation/cli//ZavorthCliRegistryOps.ts',
      'src/presentation/cli//ZavorthCliPublicSiteDocsDemoSyncRenderer.ts',
      'tests/cli/ZavorthCliPublicSiteDocsDemoSync.test.ts',
    ],
    needles: [
      'public-sync',
      'site-docs-demo',
      'public-site-sync',
      'docs-demo-sync',
      'Public Site / Docs / Demo Sync - Channel mesh9',
      'resolvePublicSiteDocsDemoSyncCliText',
      'formatPublicSiteDocsDemoSyncSnapshot',
    ],
  }),
  ruleContainsAcross({
    id: 'zavorthControl-projects-public-sync',
    label: 'ZavorthControl projects public sync',
    target: '/zavorthControl reads publicSiteDocsDemoSync and renders public preview policy',
    files: [
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/contracts/ZavorthControlContracts.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthControlRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.ts',
      'src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlControlShell.tsx',
      'tests/ai-gateway/zavorthControl/ZavorthControlPublicSiteDocsDemoSync.test.ts',
    ],
    needles: [
      'ZavorthControlPublicSiteDocsDemoSyncSnapshot',
      'publicSiteDocsDemoSync',
      'buildPublicSiteDocsDemoSync',
      'mapPublicSiteDocsDemoSync',
      'Public Site / Docs / Demo Sync',
      'policy.noStableClaimPublished',
    ],
  }),
  ruleContainsAll({
    id: 'package-exposes-public-sync-gate',
    label: 'package exposes Channel mesh9 gate',
    target: 'local QA can run public-sync:check and qa:public-sync',
    files: ['package.json'],
    needles: [
      'public-sync:check',
      'qa:public-sync',
      'scripts/public-site-docs-demo-sync-check.mjs',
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
  console.log('[public-sync] checking Channel mesh9');
  for (const rule of rules) {
    const marker = rule.status === 'passed' ? 'ok' : 'fail';
    console.log(`[public-sync] ${marker} ${rule.label}: ${rule.observed} | ${rule.target}`);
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

#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const rules = [
  filesExist(),
  packageScriptsWired(),
  workspaceCheckWired(),
  runProofPackSnapshot(),
  runRequireLiveModeSnapshot(),
];
const failed = rules.filter((rule) => rule.status === 'failed');
const snapshot = { generatedAt: new Date().toISOString(), status: failed.length > 0 ? 'failed' : 'passed', rules };

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(snapshot, null, 2));
} else {
  console.log('[zavorth-live-readiness-evidence-proof-pack] checking Certification matrix');
  for (const item of rules) {
    console.log(`[zavorth-live-readiness-evidence-proof-pack] ${item.status === 'passed' ? 'ok' : 'fail'} ${item.label}: ${item.observed} | ${item.target}`);
    for (const detail of item.details.slice(0, 10)) console.log(`  - ${detail}`);
  }
}
if (failed.length > 0) process.exitCode = 1;

function filesExist() {
  const files = [
    'src/contracts/ZavorthLiveReadinessEvidenceProofPackContract.ts',
    'src/domain/governance/infrastructure/attestation/ZavorthLiveReadinessEvidenceProofPackService.ts',
    'scripts/zavorth-live-readiness-evidence-proof-pack.ts',
    'scripts/zavorth-live-readiness-evidence-proof-pack-check.mjs',
    'tests/domain/governance/infrastructure/attestation/ZavorthLiveReadinessEvidenceProofPackService.test.ts',
  ];
  const missing = files.filter((file) => !fs.existsSync(path.join(root, file)));
  return rule('files', 'Certification matrix files exist', missing.length === 0, `${missing.length}/${files.length}`, 'all files present', missing);
}

function packageScriptsWired() {
  const scripts = JSON.parse(read('package.json')).scripts || {};
  const markers = [
    'zavorth:live-readiness-evidence-proof-pack',
    'zavorth:live-readiness-evidence-proof-pack:json',
    'zavorth:live-readiness-evidence-proof-pack:check',
  ];
  const missing = markers.filter((marker) => !scripts[marker]);
  return rule('package-scripts', 'Package scripts are wired', missing.length === 0, missing.length === 0 ? 'all scripts' : `${missing.length} missing`, markers.join(', '), missing);
}

function workspaceCheckWired() {
  const workspace = String(JSON.parse(read('package.json')).scripts?.['workspace:check'] || '');
  const marker = 'zavorth:live-readiness-evidence-proof-pack:check';
  return rule('workspace-check', 'workspace:check includes Certification matrix gate', workspace.includes(marker), workspace.includes(marker) ? 'wired' : 'missing', marker, []);
}

function runProofPackSnapshot() {
  const result = spawnSync(process.execPath, [
    path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    'scripts/zavorth-live-readiness-evidence-proof-pack.ts',
    '--json',
    '--require-pass',
  ], { cwd: root, encoding: 'utf8', env: process.env });
  if (result.status !== 0) {
    return rule('snapshot', 'Proof pack snapshot runs', false, `exit ${result.status ?? 'unknown'}`, 'valid JSON with no blocked status', compact(result.stderr, result.stdout));
  }
  try {
    const data = JSON.parse(result.stdout);
    const pass = data.contractVersion === '2026-05-14.gate-9-live-readiness-evidence-proof-pack'
      && data.status !== 'blocked'
      && data.policy?.catalogSupportIsNotLiveProof === true
      && data.policy?.defaultRoutingRequiresLiveProof === true
      && data.policy?.smokeProofDoesNotUseExternalIo === true
      && data.summary?.rawSecretsSerialized === false
      && data.summary?.providerNetworkUsed === false
      && data.summary?.liveChannelSendPerformed === false
      && data.summary?.liveProofRequired === (data.operationalClosure?.liveProofSatisfied === false)
      && ['live-proved', 'live-proof-required', 'blocked'].includes(data.operationalClosure?.status)
      && Array.isArray(data.operationalClosure?.requirements)
      && data.operationalClosure.requirements.length >= 4
      && data.operationalClosure.requirements.some((item) => item.id === 'provider.default-route-live-proof')
      && data.operationalClosure.requirements.some((item) => item.id === 'execution.strong-backend-live-proof');
    return rule('snapshot', 'Proof pack snapshot runs', pass, `status=${data.status}; entries=${data.summary?.entries}`, 'live readiness evidence with no false readiness or unsafe IO', pass ? [] : [JSON.stringify(data, null, 2)]);
  } catch (error) {
    return rule('snapshot', 'Proof pack snapshot runs', false, 'invalid JSON', 'valid JSON output', [String(error), ...compact(result.stderr, result.stdout)]);
  }
}

function runRequireLiveModeSnapshot() {
  const result = spawnSync(process.execPath, [
    path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    'scripts/zavorth-live-readiness-evidence-proof-pack.ts',
    '--json',
    '--require-live',
  ], { cwd: root, encoding: 'utf8', env: process.env });
  try {
    const data = JSON.parse(result.stdout);
    const expectedStatus = data.operationalClosure?.liveProofSatisfied === true ? 0 : 2;
    const pass = result.status === expectedStatus
      && data.operationalClosure?.codeReady === true
      && (data.operationalClosure.liveProofSatisfied === true
        || data.operationalClosure.nextCommands.length > 0)
      && data.operationalClosure.requirements.every((item) => typeof item.command === 'string' && item.command.length > 0);
    return rule(
      'require-live-mode',
      'Strict live mode fails only when live proof is actually incomplete',
      pass,
      `exit=${result.status}; closure=${data.operationalClosure?.status}`,
      'exit 0 when live-proved, exit 2 with actionable commands when live proof is missing',
      pass ? [] : [JSON.stringify(data.operationalClosure, null, 2), ...compact(result.stderr)],
    );
  } catch (error) {
    return rule('require-live-mode', 'Strict live mode fails only when live proof is actually incomplete', false, 'invalid JSON', 'valid JSON output', [String(error), ...compact(result.stderr, result.stdout)]);
  }
}

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function rule(id, label, passed, observed, target, details = []) {
  return { id, label, status: passed ? 'passed' : 'failed', observed, target, details };
}

function compact(...parts) {
  return parts.join('\n').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 12);
}

#!/usr/bin/env node
/**
 * Zavorth born-in-Docker smoke (P8/S6).
 *
 * Proves the FULL loop on a Docker-capable host:
 *   1. build the canonical production image (root Dockerfile);
 *   2. boot it through the hardened production compose (NO sandbox override —
 *      the host socket never enters a smoke run);
 *   3. wait for the REAL health route (/healthz — the zavorth-control
 *      service the runtime actually serves);
 *   4. assert the health payload (ok + service identity);
 *   5. tear everything down (volumes included).
 *
 * Exit codes (CI-distinguishable):
 *   0  — smoke green (image boots, /healthz answers, teardown clean)
 *   2  — SKIPPED: docker CLI absent or daemon unreachable
 *   1+ — smoke failed at a named step (message says which)
 *
 * Usage: npm run smoke:docker   (or: node scripts/zavorth-docker-smoke.mjs)
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COMPOSE_PROD = path.join(ROOT, 'deploy', 'docker-compose.prod.yml');
const IMAGE_TAG = `zavorth/smoke:${process.env.ZAVORTH_SMOKE_TAG || `local-${Date.now()}`}`;
const PROJECT = `zavorth-smoke-${Date.now()}`;
const HOST_PORT = Number(process.env.ZAVORTH_SMOKE_PORT || 33399);
const HEALTH_TIMEOUT_MS = Number(process.env.ZAVORTH_SMOKE_TIMEOUT_MS || 240_000);

const log = (message) => process.stdout.write(`[zavorth-docker-smoke] ${message}\n`);
const fail = (step, detail) => {
  process.stderr.write(`[zavorth-docker-smoke] FAILED at "${step}": ${detail}\n`);
  process.exit(1);
};

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, { encoding: 'utf8', ...options });
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: String(result.stdout || ''),
    stderr: String(result.stderr || ''),
  };
}

// 1. Docker present + reachable (exit 2 = skipped, not failed).
if (run('docker', ['--version']).status !== 0) {
  log('SKIP: docker CLI not found on this host.');
  process.exit(2);
}
if (run('docker', ['info']).status !== 0) {
  log('SKIP: docker daemon unreachable (is Docker Desktop / the WSL2 service running?).');
  process.exit(2);
}
for (const file of [path.join(ROOT, 'Dockerfile'), COMPOSE_PROD]) {
  if (!fs.existsSync(file)) fail('preflight', `missing ${path.relative(ROOT, file)}`);
}

// 2. Build the canonical image.
log(`building image ${IMAGE_TAG} from the root Dockerfile (this is the long step)...`);
const build = run('docker', ['build', '-t', IMAGE_TAG, ROOT], { stdio: 'inherit' });
if (!build.ok) fail('build', 'docker build exited non-zero (see output above)');

// 3. Boot through the production compose with a smoke-only override:
//    - pinned image (no rebuild race),
//    - restart: "no" (teardown must not resurrect the container),
//    - isolated host port,
//    - the sandbox override is NEVER layered in.
const overrideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-smoke-'));
const overridePath = path.join(overrideDir, 'compose.smoke.yml');
fs.writeFileSync(
  overridePath,
  [
    'services:',
    '  zavorth:',
    `    image: ${IMAGE_TAG}`,
    '    restart: "no"',
    '    ports: !override',
    `      - "${HOST_PORT}:33333"`,
    '',
  ].join('\n'),
  'utf8',
);
const composeArgs = (verb) => [
  'compose',
  '-p', PROJECT,
  '-f', COMPOSE_PROD,
  '-f', overridePath,
  ...verb,
];

log(`booting via compose (project ${PROJECT}, host port ${HOST_PORT})...`);
const up = run('docker', composeArgs(['up', '-d', '--wait=false']), { stdio: 'inherit' });
if (!up.ok) {
  run('docker', composeArgs(['down', '-v']), { stdio: 'ignore' });
  fail('compose-up', 'docker compose up exited non-zero');
}

// 4. Poll the REAL health route until the runtime answers.
log(`polling http://127.0.0.1:${HOST_PORT}/healthz (timeout ${HEALTH_TIMEOUT_MS}ms)...`);
const pollStart = Date.now();
let healthPayload = null;
for (;;) {
  const probe = run('docker', [
    'compose', '-p', PROJECT,
    'exec', '-T', 'zavorth',
    'node', '-e',
    `fetch('http://127.0.0.1:33333/healthz').then(r=>r.json()).then(j=>{console.log(JSON.stringify(j));process.exit(0)}).catch(()=>process.exit(1))`,
  ]);
  if (probe.ok) {
    try {
      healthPayload = JSON.parse(probe.stdout.trim().split('\n').pop());
    } catch {
      healthPayload = null;
    }
    if (healthPayload && healthPayload.ok === true) break;
  }
  if (Date.now() - pollStart > HEALTH_TIMEOUT_MS) {
    const logs = run('docker', composeArgs(['logs', '--tail', '80', 'zavorth']));
    run('docker', composeArgs(['down', '-v']), { stdio: 'ignore' });
    fs.rmSync(overrideDir, { recursive: true, force: true });
    fail('health', `timeout waiting for /healthz; last container logs:\n${logs.stdout}\n${logs.stderr}`);
  }
  spawnSync(process.platform === 'win32' ? 'timeout' : 'sleep', process.platform === 'win32' ? ['/t', '5'] : ['5'], { stdio: 'ignore' });
}

log(`healthy: ${JSON.stringify(healthPayload)}`);
if (healthPayload.service !== 'zavorth-control') {
  run('docker', composeArgs(['down', '-v']), { stdio: 'ignore' });
  fs.rmSync(overrideDir, { recursive: true, force: true });
  fail('health', `unexpected service identity in /healthz payload: ${String(healthPayload.service)}`);
}

// 5. Teardown (container + volumes + temp override).
const down = run('docker', composeArgs(['down', '-v']), { stdio: 'inherit' });
fs.rmSync(overrideDir, { recursive: true, force: true });
run('docker', ['rmi', '-f', IMAGE_TAG], { stdio: 'ignore' });
if (!down.ok) fail('teardown', 'docker compose down exited non-zero (clean up manually)');

log('SMOKE GREEN: image built, runtime born, /healthz answered, teardown clean.');
process.exit(0);

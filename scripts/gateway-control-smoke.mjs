#!/usr/bin/env node
/**
 * Gateway control smoke check.
 *
 * Verifies the two routes the control UI depends on before any E2E work:
 *   1. /api/settings/require-login  - settings surface must answer
 *   2. /api/web/zavorthControl/chat-v1 - control chat must reach the agent
 *      runtime through the control engine (never a bare in-process agent).
 *
 * Usage: node scripts/gateway-control-smoke.mjs [--base-url http://127.0.0.1:3000]
 * Exit code 0 = both checks pass; 1 = at least one check failed with diagnosis.
 */

import process from 'node:process';

function parseArgs(argv) {
  const args = { baseUrl: process.env.ZAVORTH_GATEWAY_BASE_URL || 'http://127.0.0.1:3000' };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--base-url' && argv[index + 1]) {
      args.baseUrl = argv[index + 1];
      index += 1;
    }
  }
  return args;
}

async function fetchJson(url, init, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const body = await response.text();
    return { status: response.status, body: body.slice(0, 400) };
  } finally {
    clearTimeout(timer);
  }
}

function report(label, ok, detail) {
  const status = ok ? 'PASS' : 'FAIL';
  console.log(`[${status}] ${label}${detail ? ` - ${detail}` : ''}`);
  return ok;
}

async function main() {
  const { baseUrl } = parseArgs(process.argv.slice(2));
  console.log(`[smoke] gateway control base url: ${baseUrl}`);
  let allOk = true;

  const settings = await fetchJson(`${baseUrl}/api/settings/require-login`).catch((error) => ({
    status: 0,
    body: String(error?.message || error),
  }));
  allOk &= report('settings require-login answers', settings.status === 200, `status=${settings.status} ${settings.body}`);

  const chat = await fetchJson(
    `${baseUrl}/api/web/zavorthControl/chat-v1`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'smoke check' }),
    },
    120000,
  ).catch((error) => ({ status: 0, body: String(error?.message || error) }));

  if (chat.status === 200 && chat.body.includes('"ok":true')) {
    allOk &= report('control chat reaches the agent runtime', true, 'status=200');
  } else if (chat.body.includes('ENGINE_UNAVAILABLE')) {
    allOk &= report(
      'control chat reaches the agent runtime',
      false,
      'engine unreachable - start the runtime (node --import tsx src/host.ts); the gateway delegates chat to it',
    );
  } else if (chat.body.includes('experience agent gateway is not configured')) {
    allOk &= report(
      'control chat reaches the agent runtime',
      false,
      'route builds a bare ExperienceCoreService - the gateway must delegate to the control engine',
    );
  } else {
    allOk &= report('control chat reaches the agent runtime', false, `status=${chat.status} ${chat.body}`);
  }

  console.log(`[smoke] result: ${allOk ? 'PASS' : 'FAIL'}`);
  process.exit(allOk ? 0 : 1);
}

main().catch((error) => {
  console.error(`[smoke] unexpected failure: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});

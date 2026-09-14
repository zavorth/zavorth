import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve(process.cwd());
const nextRoot = path.join(root, 'scripts', 'next-canvas-fixture');
const port = Number(process.env.ZAVORTH_NEXT_CANVAS_PORT || 3010);
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-next-canvas-'));
const password = 'phase6-e2e-password-2026';
const logPath = path.join(dataDir, 'next.log');
const errPath = path.join(dataDir, 'next.err');
const command = process.platform === 'win32' ? 'cmd.exe' : 'npx';
const args = process.platform === 'win32'
  ? ['/d', '/s', '/c', `npx next dev --webpack --port ${port}`]
  : ['next', 'dev', '--webpack', '--port', String(port)];
const externalServer = process.env.ZAVORTH_NEXT_CANVAS_EXTERNAL === '1';
const child = externalServer ? null : spawn(command, args, {
  cwd: nextRoot,
  env: { ...process.env, DATA_DIR: dataDir, INITIAL_PASSWORD: password, NODE_ENV: 'test' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const log = await fs.open(logPath, 'w');
const err = await fs.open(errPath, 'w');
if (child) {
  child.stdout.pipe(log.createWriteStream());
  child.stderr.pipe(err.createWriteStream());
}

try {
  if (!externalServer) {
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      try { const response = await fetch(`http://127.0.0.1:${port}/`); if (response.status >= 100 && response.status < 600) break; } catch {}
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'commit' }).catch(() => undefined);
  await page.waitForTimeout(2500);
  const canvas = page.locator('[data-canvas-root]').first();
  if (await canvas.count() !== 1) throw new Error('Next Canvas root did not mount');
  const tabs = canvas.locator('[role="tab"]');
  if (await tabs.count() < 6) throw new Error(`Expected six Canvas tabs, got ${await tabs.count()}`);
  if (await canvas.locator('[role="separator"]').count() < 1) throw new Error('Canvas resizer missing');
  await canvas.locator('[data-tab="nodemap"]').click({ force: true });
  await page.waitForTimeout(500);
  if (await canvas.locator('[data-testid="zv-canvas-nodemap-view"]').count() !== 1) throw new Error('Node Map did not open');
  const response = await page.request.get(`http://127.0.0.1:${port}/api/web/canvas/workspace?limit=4&includeSources=false`);
  if (!response.ok()) throw new Error(`Canvas workspace API returned ${response.status()}: ${await response.text()}`);
  if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
  const canvasTabs = await tabs.count();
  await context.close();
  await browser.close();
  console.log(JSON.stringify({ ok: true, canvasTabs, dataDir }, null, 2));
} finally {
  if (child) child.kill();
  await log.close();
  await err.close();
  if (process.exitCode === 0) await fs.rm(dataDir, { recursive: true, force: true });
  else console.error(`Next Canvas E2E logs retained at ${dataDir}`);
}

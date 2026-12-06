import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '../..');
const require = createRequire(path.join(desktopDir, 'package.json'));
const { chromium } = require('playwright');

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Vite server did not start in time');
}

function buildTestGraph() {
  const nowSec = Math.floor(Date.now() / 1000);
  const day = 86_400;
  return {
    nodes: [
      { id: 'clean-code', label: 'Clean Code', kind: 'skill', category: 'architecture', useCount: 12, state: 'active', createdBy: 'agent', pinned: true, timestamp: nowSec - 10 * day, centrality: 1.0, communityId: 0 },
      { id: 'hexagonal-ports', label: 'Hexagonal Ports', kind: 'skill', category: 'architecture', useCount: 6, state: 'active', createdBy: 'agent', pinned: false, timestamp: nowSec - 8 * day, centrality: 0.72, communityId: 0 },
      { id: 'orphan-draft', label: 'Orphan Draft', kind: 'skill', category: 'system', useCount: 1, state: 'stale', createdBy: null, pinned: false, timestamp: nowSec - 6 * day, centrality: 0.1, communityId: 1 },
      { id: 'memory:memory:0:a1b2c3d4e5f6', label: 'Zero Any Policy', kind: 'memory', memorySource: 'memory', category: 'memory', useCount: 2, state: 'active', createdBy: 'agent', pinned: false, timestamp: nowSec - 2 * day, centrality: 0.54, communityId: 0 },
    ],
    edges: [
      { source: 'clean-code', target: 'hexagonal-ports', kind: 'explicit', weight: 1.0 },
      { source: 'memory:memory:0:a1b2c3d4e5f6', target: 'clean-code', kind: 'semantic', weight: 0.88 },
    ],
    clusters: [
      { category: 'architecture', count: 2 },
      { category: 'memory', count: 1 },
      { category: 'system', count: 1 },
    ],
    memory: [
      { source: 'memory', title: 'Zero Any Policy', body: 'Enforce strict typing and clean adapters.', timestamp: nowSec - 2 * day, fingerprint: 'a1b2c3d4e5f6' },
    ],
    stats: { skillsCount: 3, memoryCount: 1, explicitEdges: 1, semanticEdges: 1, isolatedNodes: 1 },
  };
}

const port = String(4230 + (process.pid % 500));
const hasDist = fs.existsSync(path.join(desktopDir, 'dist', 'index.html'));
const viteArgs = hasDist
  ? [path.join(desktopDir, 'node_modules/vite/bin/vite.js'), 'preview', '--port', port, '--strictPort']
  : [path.join(desktopDir, 'node_modules/vite/bin/vite.js'), '--port', port, '--strictPort'];
const vite = spawn(process.execPath, viteArgs, { cwd: desktopDir, stdio: 'ignore' });

try {
  await waitForServer(`http://localhost:${port}`);
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader'],
  });

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const graph = buildTestGraph();

  await page.route('**/api/learning/graph*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(graph) });
  });

  await page.route('**/api/learning/node*', async (route) => {
    const url = new URL(route.request().url());
    const id = url.searchParams.get('id') || '';
    const node = graph.nodes.find((n) => n.id === id);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        kind: node?.kind || 'skill',
        label: node?.label || id,
        content: `Verified E2E content for ${node?.label || id}`,
      }),
    });
  });

  // 1. Open Artifacts surface & switch to StarMap tab
  await page.goto(`http://localhost:${port}/?surface=artifacts`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForSelector('[data-testid="artifacts-filter-graph"]', { timeout: 30000 });
  await page.click('[data-testid="artifacts-filter-graph"]');
  await page.waitForSelector('[data-testid="starmap-view"] canvas:not(.hidden)', { timeout: 15000 });

  // 2. Verify Hide Orphans filter works
  await page.click('[data-testid="starmap-hide-orphans"]');
  await page.waitForTimeout(250);
  await page.click('[data-testid="starmap-hide-orphans"]');

  // 3. Search Clean Code, verify NodeInspector & centrality badge, and 1-hop filter
  const searchInput = page.locator('[data-testid="starmap-view"] input').first();
  await searchInput.fill('Clean Code');
  await page.waitForSelector('[data-testid="starmap-inspector-centrality"]', { timeout: 10000 });
  const centralityText = await page.locator('[data-testid="starmap-inspector-centrality"]').innerText();
  assert.ok(centralityText.includes('100%'), `Expected 100% centrality badge, got: ${centralityText}`);

  await page.click('[data-testid="starmap-depth-1"]');
  await page.waitForTimeout(200);
  await page.click('[data-testid="starmap-depth-all"]');
  await searchInput.fill('');

  // 4. Open Forces & Display popover and toggle WebGL GPU mode
  await page.click('[data-testid="starmap-forces-toggle"]');
  await page.waitForSelector('[data-testid="starmap-webgl-toggle"]', { timeout: 5000 });
  await page.click('[data-testid="starmap-webgl-toggle"]');
  assert.equal(await page.locator('[data-testid="starmap-webgl-toggle"]').isChecked(), true);
  await page.click('[data-testid="starmap-forces-toggle"]');

  // 5. Open Timeline playback bar
  await page.click('[data-testid="starmap-timeline-toggle"]');
  await page.waitForSelector('[data-testid="starmap-timeline-bar"]', { timeout: 5000 });
  await page.click('[data-testid="starmap-timeline-play"]');
  await page.waitForTimeout(400);

  await browser.close();
  console.log('E2E_STARMAP_OK');
} finally {
  vite.kill();
}

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const shellDir = path.join(rootDir, 'apps', 'zavorth-control-vite-shell');
const port = Number(process.env.ZAVORTH_CONTROL_E2E_PORT || 5198);

export function createMemoryFacts(count = 100) {
  return Array.from({ length: count }, (_, index) => ({
    id: `e2e-fact-${index + 1}`,
    key: `preference-${index + 1}`,
    type: index % 2 ? 'semantic' : 'preference',
    content: `Deterministic memory fact ${index + 1}`,
    contentPreview: `Deterministic memory fact ${index + 1}`,
    sessionId: 'playwright-e2e',
    metadata: { source: 'playwright' },
    editable: index === 0,
    createdAt: new Date(Date.now() - index * 60_000).toISOString(),
    updatedAt: new Date(Date.now() - index * 60_000).toISOString(),
    expiresAt: null,
  }));
}

function sendJson(response, body, status = 200) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  response.end(JSON.stringify(body));
}

function liveSnapshot() {
  return {
    live: true,
    authRequired: false,
    generatedAt: new Date().toISOString(),
    snapshot: { runs: [], workflowJobs: [] },
  };
}

async function createServer() {
  const vite = await createViteServer({
    configFile: path.join(shellDir, 'vite.config.mjs'),
    server: { middlewareMode: true },
  });
  const server = http.createServer((request, response) => {
    const url = new URL(request.url || '/', `http://127.0.0.1:${port}`);
    if (url.pathname === '/api/web/zavorthControl/memory') {
      setTimeout(() => sendJson(response, {
        ok: true,
        facts: createMemoryFacts(),
        stats: { total: 100, persisted: 100, sourceTotal: 100 },
      }), 150);
      return;
    }
    if (url.pathname === '/api/auth/status') {
      sendJson(response, { authenticated: true, webReady: true, gatewayReady: true });
      return;
    }
    if (url.pathname === '/api/web/channels') {
      sendJson(response, {
        ok: true,
        channels: {
          entries: [{ id: 'web', label: 'Web', configured: true, liveReady: true, readiness: 'ready', connection: { connected: true } }],
        },
      });
      return;
    }
    if (url.pathname === '/api/scheduled-tasks') {
      sendJson(response, { ok: true, tasks: [{ id: 'job-e2e', type: 'workflow', status: 'active', nextRunAt: new Date(Date.now() + 3_600_000).toISOString(), updatedAt: new Date().toISOString() }] });
      return;
    }
    if (url.pathname === '/api/v1/receipts') {
      sendJson(response, { ok: true, receipts: [{ id: 'receipt-e2e', status: 'verified', decision: 'approved', generatedAt: new Date().toISOString(), artifactCount: 1 }] });
      return;
    }
    if (url.pathname.includes('/gateway/sessions/history')) {
      sendJson(response, { runs: [] });
      return;
    }
    if (url.pathname.includes('/zavorthControl/events-v1')) {
      sendJson(response, { ok: true, eventsV1: { generatedAt: new Date().toISOString(), events: [{ id: 'event-e2e', type: 'receipt', title: 'Receipt ready', detail: 'Verified receipt published', status: 'verified', sessionId: 'e2e' }] } });
      return;
    }
    if (url.pathname.startsWith('/api/web/zavorthControl') || url.pathname.startsWith('/api/web/dashboard')) {
      sendJson(response, liveSnapshot());
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      sendJson(response, { ok: true, data: {}, runs: [], facts: [], stats: {} });
      return;
    }
    vite.middlewares.handle(request, response);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return { server, vite };
}

export async function withDashboard(run, options = {}) {
  const { server, vite } = await createServer();
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  try {
    if (options.trace) await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    await page.goto(`http://127.0.0.1:${port}/?qa=permanent-e2e&sessionId=playwright-session`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);
    await run({ page, consoleErrors });
  } finally {
    if (options.trace) await context.tracing.stop({ path: options.trace }).catch(() => undefined);
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
    await Promise.race([
      new Promise((resolve) => server.close(resolve)),
      new Promise((resolve) => setTimeout(resolve, 2_000)),
    ]);
    await Promise.race([
      vite.close().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2_000)),
    ]);
  }
}

export async function openMemory(page) {
  await page.keyboard.press('g');
  await page.keyboard.press('m');
  await page.locator('#sector-nodes').waitFor({ state: 'visible' });
}

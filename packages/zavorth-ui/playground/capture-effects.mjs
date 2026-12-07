#!/usr/bin/env node
/**
 * Renders the effects playground, captures each section and records a short
 * video of the interaction. Everything lands in ~/Downloads/zavorth-effects-captures.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const playgroundDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(playgroundDir, '../../..');
const outputDir = path.join(os.homedir(), 'Downloads', 'zavorth-effects-captures');
const videoDir = path.join(outputDir, 'video');

fs.mkdirSync(outputDir, { recursive: true });
fs.rmSync(videoDir, { recursive: true, force: true });
fs.mkdirSync(videoDir, { recursive: true });

const server = await createServer({
  root: playgroundDir,
  resolve: {
    alias: {
      '@zavorth/core': path.resolve(repoRoot, 'packages/zavorth-core/src/index.ts'),
      '@tabler/icons-react': path.resolve(repoRoot, 'node_modules/@tabler/icons-react'),
      '@vscode/codicons': path.resolve(repoRoot, 'node_modules/@vscode/codicons'),
    },
  },
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', 'sonner'] },
  server: { port: 5177, host: '127.0.0.1', fs: { allow: [repoRoot] } },
  configFile: false,
});

await server.listen();
const address = server.httpServer?.address();
const port = typeof address === 'object' && address ? address.port : 5177;
const baseUrl = `http://127.0.0.1:${port}`;
console.log(`[capture] playground at ${baseUrl}`);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 960 },
  deviceScaleFactor: 2,
  recordVideo: { dir: videoDir, size: { width: 1280, height: 960 } },
});
const page = await context.newPage();
page.on('pageerror', (error) => console.error('[browser error]', error));

try {
  await page.goto(`${baseUrl}/effects.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForSelector('#section-text-reel', { timeout: 30_000 });
  await page.waitForTimeout(900);

  const shots = [
    ['#section-text-reel', 'text-reel.png'],
    ['#section-status-bars', 'status-bars.png'],
    ['#section-flip-text', 'flip-text.png'],
    ['#section-soft-reveal', 'soft-reveal.png'],
  ];
  for (const [selector, file] of shots) {
    await page.locator(selector).screenshot({ path: path.join(outputDir, file) });
    console.log(`[capture] ${file}`);
  }

  // Hover a day so the tooltip and the quieted neighbours appear in a second shot.
  const bars = page.locator('#section-status-bars .zv-status-bars__day');
  await bars.nth(21).hover();
  await page.waitForTimeout(350);
  await page.locator('#section-status-bars').screenshot({ path: path.join(outputDir, 'status-bars-tooltip.png') });
  console.log('[capture] status-bars-tooltip.png');

  // Scroll to move the reel, then record the settled page.
  await page.mouse.move(640, 480);
  for (let i = 0; i < 4; i += 1) {
    await page.mouse.wheel(0, 320);
    await page.waitForTimeout(180);
  }
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(outputDir, 'effects-full.png'), fullPage: true });
  console.log('[capture] effects-full.png');

  await page.waitForTimeout(1200);
} finally {
  await context.close();
  await browser.close();
  await server.close();
}

const videos = fs.readdirSync(videoDir).filter((file) => file.endsWith('.webm'));
if (videos[0]) {
  const finalVideo = path.join(outputDir, 'effects-demo.webm');
  fs.renameSync(path.join(videoDir, videos[0]), finalVideo);
  fs.rmSync(videoDir, { recursive: true, force: true });
  console.log(`[capture] video -> ${finalVideo}`);
}

console.log(`[capture] done -> ${outputDir}`);

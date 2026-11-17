#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const playgroundDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(playgroundDir, '../../..');
const outputDir = path.join(repoRoot, 'playwright-report', 'f0-shots');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

async function runCapture() {
  console.log('[capture] Starting Vite server for UI playground...');
  const server = await createServer({
    root: playgroundDir,
    server: {
      port: 5174,
      host: '127.0.0.1',
    },
    configFile: false,
  });

  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5174;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[capture] Vite server listening at ${baseUrl}`);

  console.log('[capture] Launching Playwright Chromium headless...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 960 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  try {
    // 1. Capture primary static and inline interactive sections
    await page.goto(`${baseUrl}/index.html`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    const sections = [
      { id: 'section-loader', file: 'loader.png' },
      { id: 'section-skeleton', file: 'skeleton.png' },
      { id: 'section-empty-state', file: 'empty-state.png' },
      { id: 'section-error-state', file: 'error-state.png' },
      { id: 'section-kbd', file: 'kbd.png' },
      { id: 'section-popover', file: 'popover.png' },
      { id: 'section-motion-spring', file: 'motion-spring.png' },
      { id: 'section-motion-animations', file: 'motion-animations.png' },
      { id: 'section-motion-channels', file: 'motion-channels.png' },
    ];

    for (const { id, file } of sections) {
      // Close any active overlay (Escape and click outside) so anchored overlays do not bleed across sections
      await page.keyboard.press('Escape');
      await page.mouse.click(10, 10);
      await page.waitForTimeout(100);

      // For channel inspector, click triggers to populate the log with actual parameters before capturing
      if (id === 'section-motion-channels') {
        const wakeBtn = await page.$('button:has-text("Trigger Wake")');
        if (wakeBtn) await wakeBtn.click();
        await page.waitForTimeout(100);

        const completeBtn = await page.$('button:has-text("Trigger Complete")');
        if (completeBtn) await completeBtn.click();
        await page.waitForTimeout(100);

        const tickBtn = await page.$('button:has-text("Trigger Tick")');
        if (tickBtn) await tickBtn.click();
        await page.waitForTimeout(150);
      }

      const element = await page.$(`#${id}`);
      if (element) {
        const dest = path.join(outputDir, file);
        await element.screenshot({ path: dest });
        console.log(`[capture] Captured: ${dest}`);
      }
    }

    // ContextMenu screenshot: right-click the target surface
    const contextSurface = await page.$('#context-menu-surface');
    if (contextSurface) {
      await page.keyboard.press('Escape');
      await page.mouse.click(10, 10);
      await page.waitForTimeout(100);

      await contextSurface.click({ button: 'right' });
      await page.waitForSelector('.zv-context-menu', { timeout: 3000 });
      await page.waitForTimeout(200);

      const sectionContextMenu = await page.$('#section-context-menu');
      if (sectionContextMenu) {
        const dest = path.join(outputDir, 'context-menu.png');
        await sectionContextMenu.screenshot({ path: dest });
        console.log(`[capture] Captured: ${dest}`);
      }

      await page.keyboard.press('Escape');
      await page.mouse.click(10, 10);
      await page.waitForTimeout(100);
    }

    // 2. Capture ConfirmDialog states
    const confirmVariants = [
      { query: 'idle', file: 'confirm-dialog-idle.png' },
      { query: 'destructive', file: 'confirm-dialog-destructive.png' },
      { query: 'pending', file: 'confirm-dialog-pending.png' },
      { query: 'error', file: 'confirm-dialog-error.png' },
    ];

    for (const { query, file } of confirmVariants) {
      await page.goto(`${baseUrl}/index.html?dialog=${query}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.zv-dialog', { timeout: 3000 });
      await page.waitForTimeout(400);

      const dialogElement = await page.$('.zv-dialog');
      if (dialogElement) {
        const dest = path.join(outputDir, file);
        await dialogElement.screenshot({ path: dest });
        console.log(`[capture] Captured: ${dest}`);
      }
    }

    // 3. Capture reduced-motion proof
    console.log('[capture] Capturing reduced-motion proof...');
    const reducedContext = await browser.newContext({
      viewport: { width: 1280, height: 960 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
    });
    const reducedPage = await reducedContext.newPage();
    await reducedPage.goto(`${baseUrl}/index.html`, { waitUntil: 'networkidle' });
    await reducedPage.waitForTimeout(400);

    const animElement = await reducedPage.$('#section-motion-animations');
    if (animElement) {
      const dest = path.join(outputDir, 'motion-reduced.png');
      await animElement.screenshot({ path: dest });
      console.log(`[capture] Captured: ${dest}`);
    }
    await reducedContext.close();

    console.log('[capture] All requested screenshots captured successfully.');
  } finally {
    await browser.close();
    await server.close();
  }
}

runCapture().catch((err) => {
  console.error('[capture] Error during capture:', err);
  process.exit(1);
});

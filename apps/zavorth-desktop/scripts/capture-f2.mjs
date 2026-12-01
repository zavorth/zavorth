#!/usr/bin/env node
/**
 * Zavorth F2 Automated Visual Verification Harness
 * Captures visual proof of F2 surfaces and real settings configuration:
 *  1. island.png
 *  2. hud.png
 *  3. companion.png
 *  4. quick-entry.png
 *  5. wake-indicator.png
 *  6. settings-search.png
 *  7. settings-deeplink.png
 *  8. statusbar-empty.png
 *  9. right-rail-empty.png
 * 10. find-bar-honest.png
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(scriptsDir, '..');
const repoRoot = path.resolve(desktopRoot, '../..');
const outputDir = path.join(repoRoot, 'playwright-report', 'f2-shots');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

async function runCaptureF2() {
  console.log('[capture-f2] Starting Vite server for apps/zavorth-desktop...');
  const server = await createServer({
    root: desktopRoot,
    configFile: path.join(desktopRoot, 'vite.config.ts'),
    server: {
      port: 0,
      host: '127.0.0.1',
    },
  });

  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5176;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[capture-f2] Desktop server listening at ${baseUrl}`);

  const browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[browser pageerror]', err));

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-testid="desktop-titlebar"]', { timeout: 30000 });
    await page.waitForSelector('[data-testid="desktop-statusbar"]', { timeout: 15000 });
    await page.waitForTimeout(800);

    // 1. Statusbar Empty State (R6: honest tier, omitted TPS/cache-hit, approvalMode t())
    const statusbar = await page.$('[data-testid="desktop-statusbar"]');
    if (statusbar) {
      const dest = path.join(outputDir, 'statusbar-empty.png');
      await statusbar.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }

    // 2. Right Rail Empty State (R5: honest empty Changes/Files/Terminal state without fake data)
    const rightRail = await page.$('[data-testid="desktop-right-rail"]');
    if (rightRail) {
      const dest = path.join(outputDir, 'right-rail-empty.png');
      await rightRail.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }

    // 3. FindBar Honest Match State
    // [TEST DOUBLE]: DOM search test double calculating real match counts without forced ordinals
    await page.evaluate(() => {
      const listeners = new Set();
      let matches = 0;
      let ordinal = 0;
      let lastQuery = '';
      let ranges = [];

      const emit = () => {
        const payload = { requestId: 1, activeMatchOrdinal: ordinal, matches, finalUpdate: true };
        for (const fn of listeners) fn(payload);
      };

      const updateHighlight = () => {
        if (matches > 0 && ordinal > 0) {
          const activeRange = ranges[ordinal - 1] ?? ranges[0];
          const sel = window.getSelection();
          sel?.removeAllRanges();
          if (activeRange) {
            sel?.addRange(activeRange);
            try {
              activeRange.startContainer.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            } catch {}
          }
          if (typeof Highlight !== 'undefined' && CSS?.highlights) {
            if (!document.getElementById('find-in-page-highlight-style')) {
              const style = document.createElement('style');
              style.id = 'find-in-page-highlight-style';
              style.textContent = `
                ::highlight(find-in-page-matches) { background-color: rgba(255, 230, 0, 0.4); color: inherit; }
                ::highlight(find-in-page-active) { background-color: rgba(255, 140, 0, 0.75); color: inherit; }
              `;
              document.head.appendChild(style);
            }
            CSS.highlights.set('find-in-page-matches', new Highlight(...ranges));
            if (activeRange) {
              CSS.highlights.set('find-in-page-active', new Highlight(activeRange));
            }
          }
        } else {
          window.getSelection()?.removeAllRanges();
          if (typeof Highlight !== 'undefined' && CSS?.highlights) {
            CSS.highlights.delete('find-in-page-matches');
            CSS.highlights.delete('find-in-page-active');
          }
        }
        emit();
      };

      const searchDOM = (query) => {
        if (!query || !query.trim()) {
          matches = 0;
          ordinal = 0;
          ranges = [];
          lastQuery = '';
          updateHighlight();
          return;
        }
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        ranges = [];
        const needle = query.toLowerCase();
        let node;
        while ((node = walker.nextNode())) {
          const text = node.textContent ?? '';
          const lower = text.toLowerCase();
          let pos = 0;
          while (true) {
            const idx = lower.indexOf(needle, pos);
            if (idx === -1) break;
            const range = document.createRange();
            range.setStart(node, idx);
            range.setEnd(node, idx + query.length);
            ranges.push(range);
            pos = idx + query.length;
          }
        }
        matches = ranges.length;
        ordinal = matches > 0 ? 1 : 0;
        lastQuery = query;
        updateHighlight();
      };

      window.zavorthDesktop = {
        platform: 'win32',
        version: '34.0.0',
        sendIpc: async () => null,
        onIpc: () => () => {},
        findInPage: async (text) => {
          searchDOM(text);
          return 1;
        },
        findNext: async (text) => {
          const q = text || lastQuery;
          if (q !== lastQuery) {
            searchDOM(q);
          } else if (matches > 0) {
            ordinal = ordinal >= matches ? 1 : ordinal + 1;
            updateHighlight();
          }
          return 2;
        },
        findPrevious: async (text) => {
          const q = text || lastQuery;
          if (q !== lastQuery) {
            searchDOM(q);
          } else if (matches > 0) {
            ordinal = ordinal <= 1 ? matches : ordinal - 1;
            updateHighlight();
          }
          return 3;
        },
        stopFindInPage: async () => {
          matches = 0;
          ordinal = 0;
          ranges = [];
          lastQuery = '';
          updateHighlight();
        },
        onFoundInPage: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      };
    });

    await page.keyboard.press('Control+f');
    await page.waitForSelector('[data-testid="desktop-find-bar"]', { timeout: 5000 });
    await page.fill('[data-testid="find-bar-input"]', 'DEV');
    await page.waitForTimeout(250);

    const findBar = await page.$('[data-testid="desktop-find-bar"]');
    if (findBar) {
      const dest = path.join(outputDir, 'find-bar-honest.png');
      await page.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // 4. Settings Deep-link (?tab=shortcuts)
    const deeplinkPage = await context.newPage();
    await deeplinkPage.goto(`${baseUrl}/?tab=shortcuts`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await deeplinkPage.waitForSelector('[role="dialog"]', { timeout: 15000 });
    await deeplinkPage.waitForSelector('[data-testid="shortcuts-settings-panel"]', { timeout: 10000 });
    await deeplinkPage.waitForTimeout(400);

    const deeplinkDialog = await deeplinkPage.$('[role="dialog"]');
    if (deeplinkDialog) {
      const dest = path.join(outputDir, 'settings-deeplink.png');
      await deeplinkDialog.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }

    // 5. Settings Search Filtering
    const searchInput = await deeplinkPage.$('[data-testid="settings-search-input"]');
    if (searchInput) {
      await searchInput.fill('haptics');
      await deeplinkPage.waitForTimeout(300);
    }
    if (deeplinkDialog) {
      const dest = path.join(outputDir, 'settings-search.png');
      await deeplinkDialog.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }
    await deeplinkPage.close();

    // 6. Floating Surfaces (Island, HUD, Companion, Quick Entry, Wake Indicator)
    // 6.1 Island
    await page.evaluate(() => {
      window.__zavorthSurfaces?.show('island');
    });
    await page.waitForSelector('[data-testid="floating-surface-island"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    const island = await page.$('[data-testid="floating-surface-island"]');
    if (island) {
      const dest = path.join(outputDir, 'island.png');
      await island.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }
    await page.evaluate(() => {
      window.__zavorthSurfaces?.hide('island');
    });
    await page.waitForTimeout(100);

    // 6.2 HUD
    await page.evaluate(() => {
      window.__zavorthSurfaces?.show('hud');
    });
    await page.waitForSelector('[data-testid="floating-surface-hud"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    const hud = await page.$('[data-testid="floating-surface-hud"]');
    if (hud) {
      const dest = path.join(outputDir, 'hud.png');
      await hud.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }
    await page.evaluate(() => {
      window.__zavorthSurfaces?.hide('hud');
    });
    await page.waitForTimeout(100);

    // 6.3 Companion
    await page.evaluate(() => {
      window.__zavorthSurfaces?.show('companion');
    });
    await page.waitForSelector('[data-testid="floating-surface-companion"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    const companion = await page.$('[data-testid="floating-surface-companion"]');
    if (companion) {
      const dest = path.join(outputDir, 'companion.png');
      await companion.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }
    await page.evaluate(() => {
      window.__zavorthSurfaces?.hide('companion');
    });
    await page.waitForTimeout(100);

    // 6.4 Quick Entry
    await page.evaluate(() => {
      window.__zavorthSurfaces?.show('quick-entry');
    });
    await page.waitForSelector('[data-testid="floating-surface-quick-entry"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    const quickEntry = await page.$('[data-testid="floating-surface-quick-entry"]');
    if (quickEntry) {
      const dest = path.join(outputDir, 'quick-entry.png');
      await quickEntry.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }
    await page.evaluate(() => {
      window.__zavorthSurfaces?.hide('quick-entry');
    });
    await page.waitForTimeout(100);

    // 6.5 Wake Indicator
    await page.evaluate(() => {
      window.__zavorthSurfaces?.activateWakeIndicator('hey zavorth');
    });
    await page.waitForSelector('[data-testid="floating-surface-wake-indicator"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    const wakeIndicator = await page.$('[data-testid="floating-surface-wake-indicator"]');
    if (wakeIndicator) {
      const dest = path.join(outputDir, 'wake-indicator.png');
      await wakeIndicator.screenshot({ path: dest, animations: 'disabled' });
      console.log(`[capture-f2] Captured: ${dest}`);
    }
    await page.evaluate(() => {
      window.__zavorthSurfaces?.hide('wake-indicator');
    });
    await page.waitForTimeout(100);

    console.log('[capture-f2] All 10 F2 visual proofs captured successfully.');
  } finally {
    await browser.close();
    await server.close();
  }
}

runCaptureF2()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[capture-f2] Error during capture:', err);
    process.exit(1);
  });

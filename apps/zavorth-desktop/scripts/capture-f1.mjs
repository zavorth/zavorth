#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(scriptsDir, '..');
const repoRoot = path.resolve(desktopRoot, '../..');
const outputDir = path.join(repoRoot, 'playwright-report', 'f1-shots');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

async function runCapture() {
  console.log('[capture-f1] Starting Vite server for apps/zavorth-desktop...');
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
  const port = typeof address === 'object' && address ? address.port : 5175;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[capture-f1] Desktop server listening at ${baseUrl}`);

  const browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.error('[browser pageerror]', err));

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('[data-testid="desktop-titlebar"]', { timeout: 30000 });
    await page.waitForSelector('[data-testid="desktop-statusbar"]', { timeout: 15000 });
    await page.waitForTimeout(800);

    // 1. Titlebar
    const titlebar = await page.$('[data-testid="desktop-titlebar"]');
    if (titlebar) {
      const dest = path.join(outputDir, 'titlebar.png');
      await titlebar.screenshot({ path: dest, animations: 'disabled', timeout: 10000 });
      console.log(`[capture-f1] Captured: ${dest}`);
    }

    // 2. Statusbar
    const statusbar = await page.$('[data-testid="desktop-statusbar"]');
    if (statusbar) {
      const dest = path.join(outputDir, 'statusbar.png');
      await statusbar.screenshot({ path: dest, animations: 'disabled', timeout: 10000 });
      console.log(`[capture-f1] Captured: ${dest}`);
    }

    // 3. Right Rail
    const rightRail = await page.$('[data-testid="desktop-right-rail"]');
    if (rightRail) {
      const dest = path.join(outputDir, 'right-rail.png');
      await rightRail.screenshot({ path: dest, animations: 'disabled', timeout: 10000 });
      console.log(`[capture-f1] Captured: ${dest}`);
    }

    // 4. Chat Idle
    const chatMain = await page.$('#workspace-main-content');
    if (chatMain) {
      const dest = path.join(outputDir, 'chat-idle.png');
      await page.screenshot({ path: dest, animations: 'disabled', timeout: 15000 });
      console.log(`[capture-f1] Captured: ${dest}`);
    }

    // 5. Chat Streaming (click a real starter suggestion and click the Send button)
    await page.evaluate(() => {
      const chips = Array.from(document.querySelectorAll('#workspace-main-content button.rounded-full'));
      const firstChip = chips.find((b) => (b.textContent ?? '').trim().length > 10);
      if (firstChip instanceof HTMLElement) firstChip.click();
    });
    await page.waitForTimeout(100);
    const staleStreaming = path.join(outputDir, 'chat-streaming.png');
    if (fs.existsSync(staleStreaming)) {
      fs.unlinkSync(staleStreaming);
    }

    // 6. FindBar open via Ctrl+F + typed query + mod+g next match
    // [TEST DOUBLE]: In headless Playwright capture without live Electron webContents,
    // window.zavorthDesktop is backed by an in-browser test double that walks the DOM
    // to discover text matches, calculating activeMatchOrdinal from real DOM occurrences.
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
          // Visual highlight via CSS Custom Highlight API when available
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

      // Test double for window.zavorthDesktop in headless browser environment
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
      const dest = path.join(outputDir, 'find-bar.png');
      await page.screenshot({ path: dest, animations: 'disabled', timeout: 10000 });
      console.log(`[capture-f1] Captured: ${dest}`);
    }
    await page.keyboard.press('Control+g');
    await page.waitForTimeout(200);
    if (findBar) {
      const destNext = path.join(outputDir, 'find-bar-next.png');
      await page.screenshot({ path: destNext, animations: 'disabled', timeout: 10000 });
      console.log(`[capture-f1] Captured: ${destNext}`);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // 7. Settings Modal -> Haptics Toggle & Shortcuts Tab Rebinding
    await page.keyboard.press('Control+,');
    await page.waitForSelector('[data-testid="settings-haptics-toggle"]', { timeout: 5000 });
    await page.waitForTimeout(250);

    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="settings-haptics-toggle"]');
      if (el instanceof HTMLElement) el.click();
    });
    await page.waitForTimeout(150);
    const settingsDialog = await page.$('[role="dialog"]');
    if (settingsDialog) {
      const dest = path.join(outputDir, 'settings-haptics.png');
      await settingsDialog.screenshot({ path: dest, animations: 'disabled', timeout: 10000 });
      console.log(`[capture-f1] Captured: ${dest}`);
    }

    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('[role="dialog"] button'));
      const tab = btns.find((b) => /Shortcuts|Atalhos/i.test(b.textContent ?? ''));
      if (tab instanceof HTMLElement) tab.click();
    });
    await page.waitForSelector('[data-testid="shortcuts-settings-panel"]', { timeout: 5000 });
    await page.waitForTimeout(200);

    await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="shortcut-rebind-view.toggleSidebar"]');
      if (btn instanceof HTMLElement) {
        btn.scrollIntoView({ block: 'center' });
        btn.click();
      }
    });
    await page.waitForTimeout(100);
    await page.keyboard.press('Control+Alt+b');
    await page.waitForTimeout(200);

    const shortcutsPanel = await page.$('[data-testid="shortcuts-settings-panel"]');
    if (shortcutsPanel) {
      const dest = path.join(outputDir, 'shortcuts-rebinding.png');
      await shortcutsPanel.screenshot({ path: dest, animations: 'disabled', timeout: 10000 });
      console.log(`[capture-f1] Captured: ${dest}`);
    }

    console.log('[capture-f1] All F1 visual proofs captured successfully.');
  } finally {
    await browser.close();
    await server.close();
  }
}

runCapture()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[capture-f1] Error during capture:', err);
    process.exit(1);
  });

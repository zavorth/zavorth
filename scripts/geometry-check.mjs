#!/usr/bin/env node
/**
 * Automated Chromium Geometry & Localization Leak Linter (Etapa 3.1).
 *
 * Audits the built Zavorth Desktop UI across Desktop (1440x900) and Compact
 * (390x844) viewports to catch:
 *   1. Horizontal layout overflow (scrollWidth > clientWidth + 2)
 *   2. Raw leaked i18n keys in visible UI copy (e.g. `action.create`)
 *   3. Zero-sized visible interactive buttons
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const desktopDir = path.join(repoRoot, 'apps/zavorth-desktop');

const require = createRequire(path.join(desktopDir, 'package.json'));
const { chromium } = require('playwright');

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'compact', width: 390, height: 844 },
];

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // booting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not respond at ${url}`);
}

const port = String(4319);
const baseUrl = `http://127.0.0.1:${port}`;
const viteBin = path.join(desktopDir, 'node_modules/vite/bin/vite.js');
const vite = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', port, '--strictPort'], {
  cwd: desktopDir,
  stdio: 'ignore',
});

const issues = [];

try {
  await waitForServer(baseUrl);
  const browser = await chromium.launch({ headless: true });

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.localStorage.setItem('zavorth:onboarding:dismissed', '1');
    });

    await page.goto(`${baseUrl}/?surface=workspace`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 1500));

    const audit = await page.evaluate(() => {
      const docOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const bodyText = document.body.innerText || '';
      const rawKeyPattern = /\b(?:action|blocoC|usage|schedule|sidebar|settings|chat)\.[a-z][a-zA-Z0-9._]+\b/g;
      const leakedKeys = Array.from(new Set(bodyText.match(rawKeyPattern) ?? []));

      const zeroSizeButtons = [];
      for (const btn of Array.from(document.querySelectorAll('button'))) {
        const style = window.getComputedStyle(btn);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0 && btn.offsetParent !== null) {
          zeroSizeButtons.push(btn.textContent?.trim() || btn.getAttribute('aria-label') || 'unnamed-button');
        }
      }

      return { docOverflow, leakedKeys, zeroSizeButtons };
    });

    if (audit.docOverflow > 2) {
      issues.push({ viewport: vp.name, kind: 'horizontal-overflow', overflowPx: audit.docOverflow });
    }
    for (const key of audit.leakedKeys) {
      issues.push({ viewport: vp.name, kind: 'leaked-i18n-key', key });
    }
    for (const btn of audit.zeroSizeButtons) {
      issues.push({ viewport: vp.name, kind: 'zero-size-button', label: btn });
    }

    await context.close();
  }

  await browser.close();
} finally {
  vite.kill();
}

const report = {
  ok: issues.length === 0,
  viewportsChecked: VIEWPORTS.map((v) => `${v.name}(${v.width}x${v.height})`),
  issueCount: issues.length,
  issues,
};
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);

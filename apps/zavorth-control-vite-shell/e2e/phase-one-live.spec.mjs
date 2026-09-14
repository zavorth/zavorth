/* eslint-env node, browser */
import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

async function openMoreSector(page, sector) {
  await page.evaluate((targetSector) => {
    document.querySelector('#dock-more-trigger')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    document.querySelector(`.dock-more__item[data-sector="${targetSector}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }, sector);
}

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await page.locator('[data-sector="overview"]').click({ force: true });
    await page.locator('[data-health-cockpit]').waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.querySelector('[data-health-cockpit]')?.textContent?.includes('Runtime health'));
    const health = await page.locator('[data-health-cockpit]').innerText();
    assert(/Runtime health/i.test(health), `health cockpit did not render: ${health}`);

    await openMoreSector(page, 'channels');
    assert(await page.locator('#sector-channels [data-channel-metric="connected"]').textContent() !== 'local', 'channel metric still uses static local placeholder');

    await openMoreSector(page, 'cron');
    assert(await page.locator('#sector-cron [data-cron-metric="jobs"]').textContent() !== '0', 'cron metric still uses static zero placeholder');

    await page.locator('[data-sector="instances"]').first().click({ force: true });
    assert(!/No completed work yet/.test(await page.locator('#sector-instances').innerText()), 'proof surface still uses static empty copy after live refresh');

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });
    assert(await page.locator('[data-offline-banner]').isVisible(), 'offline banner did not appear');
    assert(await page.locator('[data-cron-metric="jobs"]').count() === 1, 'offline test lost the active dashboard surface');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      window.dispatchEvent(new Event('online'));
    });
    assert(await page.locator('[data-offline-banner]').isHidden(), 'offline banner did not clear');
    assertNoBrowserErrors(consoleErrors);
  });
}

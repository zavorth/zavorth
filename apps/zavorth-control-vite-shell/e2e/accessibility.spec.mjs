/* eslint-env node, browser */
import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await page.locator('[data-sector="overview"]').hover();
    await page.waitForTimeout(400);
    assert(await page.locator('#zv-tooltip-bubble.zv-tooltip-visible').count() === 1, 'tooltip did not render');
    assert(await page.locator('#zv-tooltip-bubble[role="tooltip"]').count() === 1, 'tooltip role is missing');
    await page.locator('#compose-input').focus();
    assert(await page.locator('#compose-input').evaluate((node) => document.activeElement === node), 'composer cannot receive keyboard focus');
    assert(await page.locator('[aria-label]').count() > 0, 'dashboard has no accessible labels');
    assertNoBrowserErrors(consoleErrors);
  });
}

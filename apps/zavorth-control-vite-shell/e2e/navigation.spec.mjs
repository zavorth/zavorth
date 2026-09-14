/* eslint-env node, browser */
import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    for (const sector of ['overview', 'terminal', 'config']) {
      await page.locator(`.dock-node[data-sector="${sector}"]`).first().click({ force: true });
      assert(await page.locator(`#sector-${sector}`).evaluate((node) => node.classList.contains('active')), `${sector} did not activate`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#mobile-menu-trigger').evaluate((node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    assert(await page.locator('#mobile-drawer.active').count() === 1, 'mobile drawer did not open');
    await page.locator('#mobile-drawer-close').evaluate((node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    await page.waitForFunction(() => !document.querySelector('#mobile-drawer')?.classList.contains('active'));
    assert(await page.locator('#mobile-drawer.active').count() === 0, 'mobile drawer did not close');
    assertNoBrowserErrors(consoleErrors);
  });
}

import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    assert(await page.locator('#core-frame').count() === 1, 'core frame did not mount');
    assert(await page.locator('.dock-node[data-sector="terminal"]').count() === 1, 'primary navigation did not mount');
    assert(await page.locator('#compose-input').count() === 1, 'composer did not mount');
    assertNoBrowserErrors(consoleErrors);
  });
}

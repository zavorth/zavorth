import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await page.locator('.dock-more__item[data-sector="sessions"]').click({ force: true });
    await page.locator('#sector-sessions').waitFor({ state: 'visible' });
    assert(await page.locator('[data-sessions-tree-host]').count() === 1, 'sessions tree host did not mount');
    assert(await page.locator('[data-sessions-tree-host]').innerText().then((text) => /No sessions yet|Runtime locked/.test(text)), 'empty sessions state is missing');
    assert(await page.locator('[data-sessions-table]').count() === 1, 'sessions table did not mount');
    assertNoBrowserErrors(consoleErrors);
  });
}

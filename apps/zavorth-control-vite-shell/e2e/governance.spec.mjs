import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await page.locator('.dock-node[data-sector="sales-os"]').click({ force: true });
    assert(await page.locator('#sector-sales-os.active').count() === 1, 'review surface did not activate');
    assert(await page.locator('#sector-sales-os').innerText().then((text) => /approval|review|trust/i.test(text)), 'review surface lacks governance copy');

    await page.locator('.dock-node[data-sector="instances"]').click({ force: true });
    assert(await page.locator('#sector-instances.active').count() === 1, 'proof surface did not activate');
    assert(await page.locator('#sector-instances').innerText().then((text) => /receipt|proof|trace/i.test(text)), 'proof surface lacks receipt/trace copy');
    assertNoBrowserErrors(consoleErrors);
  });
}

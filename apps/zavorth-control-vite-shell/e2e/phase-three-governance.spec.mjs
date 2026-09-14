/* eslint-env node, browser */
import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await page.locator('[data-sector="skills"]').click();
    await page.waitForTimeout(250);

    assert(await page.locator('[data-skill-workshop]').count() === 1, 'skill workshop is missing');
    assert(await page.locator('[data-skill-workshop-status]').getAttribute('aria-live') === 'polite' || await page.locator('[data-skill-workshop-selection]').getAttribute('aria-live') === 'polite', 'skill workshop has no live status');
    assert(await page.locator('[data-skill-workshop-action="pin"]').isDisabled(), 'pin should require a selected skill');
    assert(await page.locator('[data-skill-workshop-action="archive"]').isDisabled(), 'archive should require a selected skill');

    await page.locator('[data-sector="agents"]').click();
    await page.waitForTimeout(250);
    assert(await page.locator('[data-plugin-os-logbook]').count() === 1, 'Plugin OS logbook is missing');
    assert(await page.locator('[data-plugin-os-logbook-status]').getAttribute('aria-live') === 'polite', 'Plugin OS status is not announced');

    await page.locator('[data-sector="overview"]').click();
    await page.waitForTimeout(250);
    assert(await page.locator('[data-observability-timeline]').count() === 1, 'temporal observability view is missing');
    assert(await page.locator('[data-observability-timeline-list]').getAttribute('aria-label'), 'timeline has no accessible label');
    assertNoBrowserErrors(consoleErrors);
  });
}

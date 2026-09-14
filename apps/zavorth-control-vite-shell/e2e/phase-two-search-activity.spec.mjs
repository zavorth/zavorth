/* eslint-env node, browser */
import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await page.keyboard.press('Control+k');
    const input = page.locator('#cmd-input');
    await input.fill('receipt');
    await page.waitForTimeout(100);
    const searchState = await page.evaluate(() => ({ state: window.ZavorthRuntimeBridge?.state?.receipts, activity: window.ZavorthRuntimeBridge?.state?.activity }));
    assert(await page.locator('[data-global-search-result]').count() > 0, `global search did not return live receipt result: ${JSON.stringify(searchState)} :: ${await page.locator('#cmd-palette-results').innerText()}`);
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));

    await page.locator('[data-sector="overview"]').click({ force: true });
    await page.waitForFunction(() => document.querySelector('[data-activity-list]')?.textContent?.includes('Receipt ready'));
    const activity = page.locator('[data-activity-list] .activity-row').first();
    assert(await activity.count() === 1, 'activity row did not render');
    await page.locator('#sector-overview [data-activity-filter]').evaluate((input) => {
      input.value = 'missing-value';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(100);
    assert(await page.locator('[data-activity-list] .activity-row').count() === 0, `activity filter did not filter events: ${await page.locator('[data-activity-filter]').inputValue()} :: ${await page.locator('[data-activity-list]').innerText()}`);
    await page.locator('#sector-overview [data-activity-filter]').evaluate((input) => {
      input.value = 'receipt';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(100);
    assert(await page.locator('[data-activity-list] .activity-row').count() === 1, 'activity filter did not restore matching events');
    const downloadPromise = page.waitForEvent('download', { timeout: 5_000 });
    await page.locator('[data-activity-export]').evaluate((node) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    assert((await downloadPromise).suggestedFilename().startsWith('zavorth-activity-'), 'activity export did not produce a download');
    const hoverTarget = page.locator('[data-sector="overview"]').first();
    await hoverTarget.evaluate((node) => {
      node.setAttribute('data-hovercard-title', 'Correlation');
      node.setAttribute('data-hovercard', 'Activity correlation is available in the activity panel.');
    });
    await hoverTarget.hover();
    await page.waitForTimeout(300);
    await page.locator('#zv-hovercard').waitFor({ state: 'attached', timeout: 5_000 });
    const hovercardState = await page.locator('#zv-hovercard').evaluate((node) => ({ hidden: node.hidden, text: node.textContent }));
    assert(!hovercardState.hidden, `correlation hovercard did not render: ${JSON.stringify(hovercardState)}`);
    assert(await page.locator('#zv-hovercard').innerText().then((text) => /Correlation|not published/i.test(text)), 'hovercard lacks correlation context');
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert(await page.locator('#zv-hovercard').evaluate((node) => node.hasAttribute('hidden')), 'hovercard did not close with Escape');

    await page.locator('[data-sector="sessions"]').click({ force: true });
    await page.locator('[data-session-status-filter]').selectOption('done');
    assert(await page.locator('[data-session-status-filter]').inputValue() === 'done', 'session status filter did not persist');
    assertNoBrowserErrors(consoleErrors);
  });
}

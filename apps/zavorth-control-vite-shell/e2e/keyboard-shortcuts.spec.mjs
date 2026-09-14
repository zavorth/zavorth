/* eslint-env node, browser */
import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await page.keyboard.press('g');
    await page.keyboard.press('d');
    assert(await page.locator('#sector-overview.active').count() === 1, 'g d did not open dashboard');
    await page.keyboard.press('Control+k');
    assert(await page.locator('#cmd-palette.active').count() === 1, 'Control+k did not open palette');
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', shiftKey: true, bubbles: true })));
    assert(await page.locator('#core-modal.active').count() === 1, 'help shortcut did not open modal');
    assert(await page.locator('#core-modal-title').textContent() === 'Keyboard shortcuts', 'help modal title is incorrect');
    await page.keyboard.press('Escape');
    const input = page.locator('#compose-input');
    await input.focus();
    await page.keyboard.press('g');
    await page.keyboard.press('d');
    assert(await page.locator('#sector-overview.active').count() === 1, 'editable field incorrectly captured navigation shortcut');
    assertNoBrowserErrors(consoleErrors);
  });
}

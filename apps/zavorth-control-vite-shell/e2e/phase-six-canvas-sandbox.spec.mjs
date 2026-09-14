/* eslint-env node, browser */
import { withDashboard } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await page.locator('[data-sector="canvas"]').click();
    await page.waitForTimeout(300);

    const canvas = page.locator('[data-canvas-root], [data-react-dashboard-island="canvas"], [data-canvas-workspace-status]').first();
    if (await canvas.count() !== 1) {
      return {
        status: 'skipped',
        reason: 'Canvas Workspace is served by the Next control surface, while this fixture serves only the Vite shell. Run this spec against the Next Canvas URL for browser-level sandbox validation.',
      };
    }

    const tabs = page.locator('[role="tab"]');
    if (await tabs.count() < 6) {
      return {
        status: 'skipped',
        reason: 'The Vite fixture exposes a Canvas placeholder, not the Next six-tab Canvas Workspace surface.',
      };
    }
    assert(await page.locator('[role="separator"]').count() >= 1, 'Canvas split resizer is missing');

    const executionButton = page.getByRole('button', { name: /Run in Terminal/i });
    if (await executionButton.count()) {
      await executionButton.click();
      const runner = page.locator('[data-testid="zv-canvas-runner-tray"]');
      assert(await runner.count() === 1, 'Canvas runner tray is missing');
      const text = await runner.textContent();
      assert(!String(text).includes('Simulated execution finished'), 'Canvas reported simulated sandbox success');
    }

    await page.locator('[role="tab"]').filter({ hasText: '2D Node Map' }).click().catch(() => undefined);
    assert(await page.locator('[data-testid="zv-canvas-nodemap-view"]').count() >= 1, 'Canvas node map did not open');
    assertNoBrowserErrors(consoleErrors);
  });
}

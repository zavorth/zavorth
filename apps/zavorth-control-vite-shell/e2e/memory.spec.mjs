import { withDashboard, openMemory } from './support/dashboard-fixture.mjs';
import { assert, assertNoBrowserErrors } from './support/assert.mjs';

export async function run() {
  await withDashboard(async ({ page, consoleErrors }) => {
    await openMemory(page);
    await page.locator('[data-zv-memory-browser] .zv-mem-search').waitFor({ state: 'visible', timeout: 10_000 });
    await page.locator('[data-zv-memory-browser] [data-zv-mem-refresh]').click();
    await page.locator('[data-zv-memory-browser] .zv-skeleton-stack').waitFor({ state: 'visible' });
    await page.locator('[data-zv-memory-browser] .zv-mem-search').waitFor({ state: 'visible', timeout: 10_000 });
    assert(await page.locator('[data-zv-memory-browser] [data-zv-mem-virtualized]').count() === 1, 'memory list was not virtualized');
    const initialCount = await page.locator('[data-zv-memory-browser] [data-zv-mem-item]').count();
    assert(initialCount < 100, `virtualizer rendered all facts (${initialCount})`);
    const viewport = page.locator('[data-zv-memory-browser] [data-zv-mem-viewport]');
    await viewport.evaluate((node) => { node.scrollTop = node.scrollHeight; node.dispatchEvent(new Event('scroll', { bubbles: true })); });
    await page.waitForTimeout(100);
    assert(await page.locator('[data-zv-memory-browser] [data-zv-mem-item]').first().getAttribute('data-zv-mem-id') !== 'e2e-fact-1', 'virtual window did not move');
    await page.locator('[data-zv-memory-browser] [data-zv-mem-search]').fill('fact 1');
    assert(await page.locator('[data-zv-memory-browser] [data-zv-mem-item]').count() > 0, 'memory search returned no matching fact');
    await page.locator('[data-zv-memory-browser] [data-zv-mem-search]').fill('');
    await page.locator('[data-zv-memory-browser] [data-zv-mem-item]').first().locator('[data-zv-mem-toggle]').click();
    assert(await page.locator('[data-zv-memory-browser] .zv-mem-item--expanded').count() === 1, 'memory expansion failed');
    assert(await page.locator('[data-zv-memory-browser] [data-zv-mem-virtualized]').count() === 0, 'expanded fact kept variable-height virtualization active');
    assertNoBrowserErrors(consoleErrors);
  });
}

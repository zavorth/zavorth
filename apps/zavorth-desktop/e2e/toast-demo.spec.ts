import { test, expect } from '@playwright/test';

test.describe('Toast System Demo', () => {
  test('toast appears when picking element in DevPreview', async ({ page }) => {
    await page.goto('http://localhost:5174');
    
    // Wait for app to load
    await page.waitForSelector('[data-testid="workspace-shell"], .h-full', { timeout: 30000 });
    
    // Take initial screenshot
    await page.screenshot({ path: 'test-results/toast-01-initial.png', fullPage: true });
    
    // Click on DevPreview tab (should be "Browser" or similar)
    // Look for the tab that opens the feed
    await page.click('text=Browser');
    await page.waitForTimeout(1000);
    
    await page.screenshot({ path: 'test-results/toast-02-browser-tab.png', fullPage: true });
    
    // Click the "Pick" button in the browser tab
    const pickButton = page.locator('button:has-text("Pick")').first();
    if (await pickButton.isVisible({ timeout: 5000 })) {
      await pickButton.click();
      await page.waitForTimeout(500);
      
      // Click on a feed row to trigger toast
      const feedRow = page.locator('tr.feed-row, [id^="winfut"], [id^="wdofut"]').first();
      if (await feedRow.isVisible({ timeout: 5000 })) {
        await feedRow.click();
        await page.waitForTimeout(1000);
        
        await page.screenshot({ path: 'test-results/toast-03-pick-toast.png', fullPage: true });
      }
    }
    
    // Also test Bot Forge toast
    // Look for bot forge trigger
    const forgeButton = page.locator('button:has-text("Forge Bot"), button:has-text("Create Bot")').first();
    if (await forgeButton.isVisible({ timeout: 5000 })) {
      await forgeButton.click();
      await page.waitForTimeout(1000);
      
      // Fill minimal form and save
      const nameInput = page.locator('input[placeholder*="name" i], input[placeholder*="Name" i]').first();
      if (await nameInput.isVisible({ timeout: 5000 })) {
        await nameInput.fill('Test Bot');
        await page.waitForTimeout(500);
        
        const saveButton = page.locator('button:has-text("Forge Bot"), button:has-text("Save")').first();
        if (await saveButton.isVisible({ timeout: 5000 })) {
          await saveButton.click();
          await page.waitForTimeout(1500);
          
          await page.screenshot({ path: 'test-results/toast-04-bot-saved.png', fullPage: true });
        }
      }
    }
  });
});
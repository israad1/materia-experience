import { expect, test } from '@playwright/test';

for (const slug of ['explore', 'simulate', 'quantum', 'academy', 'research', 'workbench', 'validation'])
  test(`${slug}: no horizontal overflow on small screens`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${slug}/`);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

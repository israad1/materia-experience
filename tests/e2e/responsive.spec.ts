import { expect, test } from '@playwright/test';
import { disableWebGL2, gfxSettled } from './helpers';

const SIZES = [
  [1920, 1080],
  [1440, 900],
  [1280, 800],
  [768, 1024],
  [390, 844],
  [375, 667],
  [844, 390],
] as const;

for (const [w, h] of SIZES) {
  test(`no horizontal overflow and usable controls at ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await gfxSettled(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // Every chapter is reachable from the visible navigation at this size.
    const desktopNav = page.locator('.chapters');
    if (await desktopNav.isVisible()) {
      await expect(desktopNav.getByRole('link')).toHaveCount(6);
    } else {
      await page.getByRole('button', { name: 'Chapters' }).click();
      const d = page.getByRole('dialog', { name: 'Chapters' });
      await expect(d.getByRole('link')).toHaveCount(6);
      await d.getByRole('link', { name: 'The laboratory' }).click();
      await expect(d).toBeHidden();
    }
    // Touch targets in the laboratory are at least 44px tall.
    await page.locator('#laboratory').scrollIntoViewIfNeeded();
    const small = await page.$$eval('#laboratory .btn:not([hidden])', (els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).length);
    expect(small).toBe(0);
  });
}

for (const [w, h] of SIZES) {
  test(`study panel fits and stays usable at ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/?study#laboratory');
    const panel = page.locator('#study');
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(w);
    expect(box.y + box.height).toBeLessThanOrEqual(h);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // The header toggle stays reachable and named, even when icon-only.
    await expect(page.getByRole('button', { name: 'Study', exact: true })).toBeVisible();
    // Panel controls meet the 44px touch-target size.
    const small = await page.$$eval('#study button, #study .study-seg__item label, #study .study-option', (els) =>
      els.filter((e) => (e as HTMLElement).offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent?.trim()),
    );
    expect(small).toEqual([]);
  });
}

test('visual regression: static-fallback composition @chromium', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Baselines are kept for Chromium only');
  await page.addInitScript(disableWebGL2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await gfxSettled(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('fallback-genesis.png', { mask: [page.locator('[data-readout]')] });
  await page.goto('/#laboratory');
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('fallback-laboratory.png');
});

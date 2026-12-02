import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

test.describe('study mode', () => {
  test('opens from the header, follows the chapter, and closes with Escape', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    const toggle = page.getByRole('button', { name: 'Study', exact: true });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    const panel = page.getByRole('complementary', { name: /./ });
    await expect(panel).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#study-title')).toHaveText('Surface tension');
    await expect(page.locator('#study-title')).toBeFocused();

    await page.evaluate(() => document.getElementById('crystallization')!.scrollIntoView());
    await expect(page.locator('#study-title')).toHaveText('Crystals and unit cells', { timeout: 8000 });

    await page.locator('#study-title').press('Escape');
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('?study opens the panel on load, ready to share', async ({ page }) => {
    await page.goto('/?study#dissolution');
    await expect(page.locator('#study')).toBeVisible();
    await expect(page.locator('#study-title')).toHaveText('Energy and phase change', { timeout: 8000 });
  });

  test('a prediction is checked, explained and remembered', async ({ page }) => {
    await page.goto('/?study');
    const panel = page.locator('#study');
    await panel.getByRole('radio', { name: 'They merge into one larger drop' }).check();
    await panel.getByRole('button', { name: 'Check my prediction' }).click();
    await expect(panel.getByText('Your prediction was right.')).toBeVisible();
    await expect(panel.getByText(/about 21% less surface/)).toBeVisible();
    await page.reload();
    await expect(page.locator('#study').getByText('Your prediction was right.')).toBeVisible();
  });

  test('phase diagram explorer gives real answers and is keyboard operable', async ({ page }) => {
    await page.goto('/?study#laboratory');
    const tool = page.locator('[data-tool="phase"]');
    await expect(tool).toBeVisible({ timeout: 8000 });
    const out = tool.locator('.study-readout');
    await expect(out).toContainText('water is a liquid');
    await tool.getByRole('button', { name: 'Triple point' }).click();
    await expect(out).toContainText('triple point: solid, liquid and gas coexist');
    await tool.getByRole('radio', { name: 'Carbon dioxide' }).check();
    await tool.getByRole('button', { name: 'Dry ice on a table' }).click();
    await expect(out).toContainText('on the sublimation line');
    const temp = tool.getByRole('slider', { name: 'Temperature' });
    await temp.focus();
    for (let i = 0; i < 40; i++) await temp.press('ArrowRight');
    await expect(out).toContainText('carbon dioxide is a gas');
    await expect(temp).toHaveAttribute('aria-valuetext', /°C/);
  });

  test('unit cell explorer computes packing and density', async ({ page }) => {
    await page.goto('/?study#crystallization');
    const tool = page.locator('[data-tool="unit-cell"]');
    await expect(tool).toBeVisible({ timeout: 8000 });
    await expect(tool.locator('dd').nth(2)).toHaveText('74.0%');
    await tool.getByRole('radio', { name: 'Body-centred' }).check();
    await expect(tool.locator('dd').first()).toHaveText('2');
    await expect(tool.locator('dd').nth(2)).toHaveText('68.0%');
    await expect(tool.getByRole('row', { name: /Iron/ })).toContainText('7.87');
  });

  test('quiz scores answers and remembers the best score', async ({ page }) => {
    await page.goto('/?study');
    const panel = page.locator('#study');
    await panel.getByRole('button', { name: 'Quiz' }).click();
    await expect(page.locator('#study-title')).toHaveText('Check yourself');
    // Answer every question with its first option, then check.
    const groups = panel.locator('.study-q');
    const n = await groups.count();
    expect(n).toBe(8);
    for (let i = 0; i < n; i++) await groups.nth(i).getByRole('radio').first().check();
    await panel.getByRole('button', { name: 'Check answers' }).click();
    await expect(panel.getByText(/You scored \d of 8/)).toBeVisible();
    await expect(panel.locator('.study-why:not([hidden])')).toHaveCount(8);
    await page.reload();
    await page.locator('#study').getByRole('button', { name: 'Quiz' }).click();
    await expect(page.locator('#study').getByText(/Your best so far: \d of 8/)).toBeVisible();
  });

  test('axe finds no serious issues with the panel open', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'One engine is enough for axe');
    await page.goto('/?study#laboratory');
    await expect(page.locator('[data-tool="phase"]')).toBeVisible({ timeout: 8000 });
    const r = await new AxeBuilder({ page }).include('#study').analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((x) => x.target.join(' ')).join(', ')}`)).toEqual([]);
  });
});

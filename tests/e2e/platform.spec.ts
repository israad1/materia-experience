import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { disableWebGL2, watchErrors } from './helpers';

const PAGES = [
  ['explore', 'Materials and molecules'],
  ['simulate', 'Computational laboratories'],
  ['quantum', null],
  ['academy', 'Learn the science behind the labs'],
  ['research', 'Literature and sources'],
  ['workbench', 'Python in your browser'],
  ['validation', 'How we know the numbers are right'],
] as const;

for (const [slug, title] of PAGES) {
  test(`${slug}: loads without errors and passes axe`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`/${slug}/`);
    const h1 = page.locator('h1');
    await expect(h1).toBeVisible();
    if (title) await expect(h1).toHaveText(title);
    await page.waitForTimeout(500);
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('canvas').analyze();
    const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('global search finds a lesson and navigates to it', async ({ page }) => {
  await page.goto('/simulate/');
  await page.keyboard.press('/');
  const box = page.getByRole('combobox');
  await expect(box).toBeFocused();
  await box.fill('bragg');
  await page.getByRole('option', { name: /Crystal lattices/ }).click();
  await expect(page).toHaveURL(/\/academy\/#crystals/);
});

test('explore: curated structures, measurements and shareable URLs', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/explore/?s=cat:cscl');
  await expect(page.locator('.panel h3').filter({ hasText: 'Caesium chloride' })).toBeVisible();
  await expect(page.locator('.kv').first()).toContainText('4.123');
  await page.getByRole('button', { name: /^Silicon/ }).click();
  await expect(page).toHaveURL(/s=cat%3Asi/);
  await expect(page.locator('.kv').first()).toContainText('2.32');
  await expect(page.locator('#viewer')).toContainText('d(111) = 3.136 Å');
  await page.getByRole('button', { name: 'Pin for comparison' }).click();
  await expect(page.locator('#compare table')).toContainText('Silicon');
  expect(errors).toEqual([]);
});

test('explore: uploads are parsed locally and bad files are rejected clearly', async ({ page }) => {
  await page.goto('/explore/');
  const xyz = '3\nwater\nO 0 0 0\nH 0.757 0.586 0\nH -0.757 0.586 0\n';
  await page.setInputFiles('#src-file', { name: 'w.xyz', mimeType: 'text/plain', buffer: Buffer.from(xyz) });
  await expect(page.locator('[role=status]').first()).toContainText('3 atoms');
  await page.setInputFiles('#src-file', { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.locator('[role=status]').first()).toContainText('Unrecognised format');
});

test('explore: 2D fallback without WebGL still measures', async ({ page }) => {
  await page.addInitScript(disableWebGL2);
  await page.goto('/explore/?s=cat:water');
  await expect(page.locator('.viewer')).toHaveAttribute('data-mode', '2d');
  await expect(page.locator('[role=status]').first()).toContainText('2D');
});

test('academy: answers are checked and progress persists', async ({ page }) => {
  await page.goto('/academy/#eos');
  await page.fill('#eos-p1', '0.9036');
  await page.locator('#eos-p1').press('Enter');
  await expect(page.locator('#eos-p1-fb')).toHaveText('Correct.');
  await page.reload();
  await expect(page.locator('#lessons')).toContainText('1 of 13 problems solved');
});

test('validation: all live benchmarks pass', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/validation/');
  await page.getByRole('button', { name: 'Run all benchmarks' }).click();
  await expect(page.locator('#live [role=status]')).toHaveText(/(\d+) of \1 benchmarks passed/, { timeout: 60_000 });
});

test('simulate: molecular dynamics runs and reports a temperature', async ({ page }) => {
  await page.goto('/simulate/#md');
  await page.getByRole('button', { name: 'Step 100' }).click();
  await expect(page.locator('#md .readouts').first()).toContainText(/\d/, { timeout: 15_000 });
});

test('workbench: templates load into the editor without downloading Python', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/workbench/');
  await page.selectOption('#wb-tpl', 'debye');
  await page.getByRole('button', { name: 'Load template' }).click();
  await expect(page.locator('#wb-code')).toHaveValue(/Debye model/);
  expect(requests.some((u) => u.includes('pyodide'))).toBe(false);
});

test('homepage links into the platform', async ({ page }) => {
  await page.goto('/');
  const nav = page.locator('.colophon__platform');
  await expect(nav.getByRole('link', { name: /Explore/ })).toHaveAttribute('href', '/explore/');
  await expect(nav.getByRole('link', { name: 'How the science is validated' })).toHaveAttribute('href', '/validation/');
});

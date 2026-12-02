import { expect, test } from '@playwright/test';
import { disableWebGL2, gfxSettled, watchErrors } from './helpers';

test.describe('page initialisation', () => {
  test('meaningful content is present before graphics, with no console errors', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Matter in motion.' })).toBeAttached();
    await expect(page.getByText('An exploration of the invisible forces that shape everything.')).toBeVisible();
    const gfx = await gfxSettled(page);
    expect(['webgl2', 'static']).toContain(gfx);
    await page.waitForTimeout(1500);
    expect(errors).toEqual([]);
  });

  test('critical assets load: fonts, icons, social image', async ({ page, request }) => {
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('800 40px "Bricolage Grotesque Variable"'))).toBe(true);
    for (const path of ['/favicon.svg', '/og.png', '/apple-touch-icon.png', '/site.webmanifest', '/fonts/bricolage-latin-var.woff2']) {
      expect((await request.get(path)).status(), path).toBe(200);
    }
  });

  test('metadata is complete', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/MATERIA/);
    expect(await page.locator('meta[name="description"]').getAttribute('content')).toBeTruthy();
    expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toMatch(/og\.png$/);
  });
});

test.describe('navigation', () => {
  test('chapter links move through the experience and mark the current chapter', async ({ page }) => {
    await page.goto('/');
    await gfxSettled(page);
    for (const [label, id] of [['Liquid', 'liquid'], ['Laboratory', 'laboratory'], ['Genesis', 'genesis']] as const) {
      await page.locator('.chapters').getByRole('link', { name: label }).click();
      await expect(page.locator(`.chapters a[data-chapter="${id}"]`)).toHaveAttribute('aria-current', 'true', { timeout: 6000 });
    }
  });

  test('direct entry to a chapter anchor works and survives refresh', async ({ page }) => {
    await page.goto('/#laboratory');
    await gfxSettled(page);
    await expect(page.getByRole('heading', { name: 'The laboratory' })).toBeInViewport();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'The laboratory' })).toBeInViewport();
  });

  test('begin again returns to the top', async ({ page }) => {
    await page.goto('/#singularity');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole('button', { name: 'Begin again' }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 8000 }).toBeLessThan(10);
  });
});

test.describe('laboratory', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#laboratory');
    const gfx = await gfxSettled(page);
    // Without hardware WebGL the panel is intentionally disabled; that path is covered under "graphics fallback".
    test.skip(gfx === 'static', 'The live laboratory needs hardware-accelerated WebGL 2');
  });

  test('material presets switch and load their own conditions', async ({ page }) => {
    await page.getByRole('radio', { name: 'Plasma' }).click();
    await expect(page.getByRole('radio', { name: 'Plasma' })).toBeChecked();
    await expect(page.locator('#param-temperature-out')).toHaveText('0.92');
    await expect(page).toHaveURL(/mat=plasma/);
    await page.getByRole('radio', { name: 'Obsidian' }).click();
    await expect(page.locator('#param-viscosity-out')).toHaveText('0.95');
  });

  test('sliders are real range inputs, keyboard operable, and update the share link', async ({ page }) => {
    const slider = page.getByRole('slider', { name: 'Gravity' });
    await slider.focus();
    await page.keyboard.press('End');
    await expect(page.locator('#param-gravity-out')).toHaveText('1.00');
    await expect(page).toHaveURL(/grv=100/);
    await expect(slider).toHaveAttribute('aria-valuetext', '1.00 of 1');
  });

  test('pause, resume and reset', async ({ page }) => {
    const run = page.locator('[data-lab="run"]');
    await run.click();
    await expect(run).toHaveAttribute('aria-pressed', 'true');
    await expect(run).toHaveText('Resume simulation');
    await page.getByRole('slider', { name: 'Temperature' }).fill('77');
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('#param-temperature-out')).toHaveText('0.08');
    await expect(run).toHaveAttribute('aria-pressed', 'false');
  });

  test('a shared link restores the configuration, with validation', async ({ page }) => {
    await page.goto('/?mat=ferrofluid&tmp=60&grv=9999&vis=oops#laboratory');
    await expect(page.getByRole('radio', { name: 'Ferrofluid' })).toBeChecked();
    await expect(page.locator('#param-temperature-out')).toHaveText('0.60');
    await expect(page.locator('#param-gravity-out')).toHaveText('1.00');
    await expect(page.locator('#param-viscosity-out')).toHaveText('0.45');
  });

  test('fullscreen enters and exits where supported', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Headless fullscreen is reliable only in Chromium');
    await page.getByRole('button', { name: 'Enter fullscreen' }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('laboratory');
    await expect(page.locator('#laboratory > #gl')).toHaveCount(1);
    await page.getByRole('button', { name: 'Exit fullscreen' }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
    await expect(page.locator('body > #gl')).toHaveCount(1);
  });
});

test.describe('settings and motion', () => {
  test('settings dialog changes quality, persists it, and closes with Escape', async ({ page }) => {
    await page.goto('/');
    await gfxSettled(page);
    const open = page.getByRole('button', { name: 'Settings' });
    await open.click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Low').check();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('materia:prefs:v1')!).quality)).toBe('low');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
  });

  test('honours prefers-reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  });

  test('pause motion toggle is announced and persisted', async ({ page }) => {
    await page.goto('/');
    const btn = page.locator('#motion-toggle');
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'paused');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'paused');
  });
});

test.describe('graphics fallback', () => {
  test('without WebGL 2 the site stays complete and readable', async ({ page }) => {
    const errors = watchErrors(page);
    await page.addInitScript(disableWebGL2);
    await page.goto('/');
    expect(await gfxSettled(page)).toBe('static');
    for (const name of ['Order from disorder.', 'Every bond is temporary.', 'Liquid remembers the last touch.', 'The laboratory', 'Everything transforms.']) {
      await expect(page.getByRole('heading', { name })).toBeAttached();
    }
    await page.locator('#laboratory').scrollIntoViewIfNeeded();
    await expect(page.getByText('The laboratory needs WebGL 2')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('recovers from a lost WebGL context', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Context-loss simulation uses a Chromium extension path');
    await page.goto('/');
    test.skip((await gfxSettled(page)) !== 'webgl2', 'No WebGL 2 in this environment');
    await page.evaluate(() => {
      const gl = (document.getElementById('gl') as HTMLCanvasElement).getContext('webgl2')!;
      (window as unknown as { __lc: WEBGL_lose_context }).__lc = gl.getExtension('WEBGL_lose_context')!;
      (window as unknown as { __lc: WEBGL_lose_context }).__lc.loseContext();
    });
    await expect(page.locator('html')).toHaveAttribute('data-gfx', 'static');
    await page.evaluate(() => (window as unknown as { __lc: WEBGL_lose_context }).__lc.restoreContext());
    await expect(page.locator('html')).toHaveAttribute('data-gfx', 'webgl2');
  });
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { gfxSettled } from './helpers';

const CHAPTERS = ['genesis', 'crystallization', 'dissolution', 'liquid', 'laboratory', 'singularity'];

/**
 * WCAG contrast of every fully visible text element on screen, against the colour it
 * actually sits on: the chapter background (body, from --bg, which cross-fades with the story)
 * with any translucent ancestor backgrounds composited over it. axe can't do this here,
 * because the fixed canvas overlaps all text and axe then reports "incomplete".
 */
function lowContrast(page: Page) {
  return page.evaluate(() => {
    type C = [number, number, number, number];
    const parse = (s: string): C => {
      const m = s.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      // rgb(r g b / a) or rgba(r,g,b,a)
      return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1];
    };
    const over = (top: C, base: C): C => [0, 1, 2].map((i) => top[i] * top[3] + base[i] * (1 - top[3])).concat(1) as C;
    const lum = (c: C) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const htmlBg = parse(getComputedStyle(document.documentElement).backgroundColor);
    const page = over(parse(getComputedStyle(document.body).backgroundColor), htmlBg[3] > 0 ? htmlBg : [255, 255, 255, 1]);
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !n.textContent!.trim()) continue;
      seen.add(el);
      // Inert content is an inactive component, which WCAG exempts from contrast.
      if (el.closest('[aria-hidden="true"], dialog:not([open]), .sr-only, [hidden], [inert]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      // Dimmed text counts at its rendered colour; only near-invisible (mid-reveal) text is skipped.
      let opacity = 1;
      const layers: C[] = [];
      for (let a: Element | null = el; a && a !== document.documentElement; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.visibility === 'hidden' || cs.display === 'none') opacity = 0;
        opacity *= Number(cs.opacity);
        const bg = parse(cs.backgroundColor);
        if (bg[3] > 0 && a.tagName !== 'BODY') layers.unshift(bg);
      }
      if (opacity < 0.3) continue;
      const base = layers.reduce((acc, l) => over(l, acc), page);
      const cs = getComputedStyle(el);
      const c = parse(cs.color);
      const fg = over([c[0], c[1], c[2], c[3] * opacity], base);
      const [l1, l2] = [lum(fg), lum(base)].sort((x, y) => y - x);
      const ratio = (l1 + 0.05) / (l2 + 0.05);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) out.push(`${el.tagName.toLowerCase()}.${el.className} "${n.textContent!.trim().slice(0, 30)}" ${ratio.toFixed(2)}:1`);
    }
    return out;
  });
}

async function goToChapter(page: Page, id: string, at = 0.5) {
  await page.evaluate(([cid, f]) => {
    const s = document.getElementById(cid as string)!;
    window.scrollTo(0, s.getBoundingClientRect().top + scrollY + Math.max(0, s.offsetHeight - innerHeight) * (f as number));
  }, [id, at] as const);
  // The background is written once per rendered frame, and software GL in headless runs can
  // stall for a while on entering a chapter. Compare readings a few *frames* apart, not ms.
  const afterFrames = () =>
    page.evaluate(() => new Promise<string>((done) => {
      let n = 0;
      const f = () => (++n >= 6 ? done(getComputedStyle(document.body).backgroundColor) : requestAnimationFrame(f));
      requestAnimationFrame(f);
    }));
  let prev = await afterFrames();
  for (let i = 0; i < 20; i++) {
    const bg = await afterFrames();
    if (bg === prev) break;
    prev = bg;
  }
}

test.describe('accessibility', () => {
  test('axe: no serious violations', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'One engine is enough for axe');
    await page.goto('/');
    await gfxSettled(page);
    // Contrast is checked per chapter below; axe can't resolve it under the fixed canvas.
    const r = await new AxeBuilder({ page }).disableRules(['color-contrast']).analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  });

  for (const id of CHAPTERS) {
    test(`text contrast meets WCAG AA in ${id}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await gfxSettled(page);
      for (const at of [0.25, 0.75]) {
        await goToChapter(page, id, at);
        expect(await lowContrast(page), `at ${at}`).toEqual([]);
      }
    });
  }
});

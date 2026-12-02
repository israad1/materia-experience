import type { ConsoleMessage, Page } from '@playwright/test';

/** Collect console errors and page errors, ignoring noise unrelated to the app. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // Headless GPUs sometimes print driver performance notes as errors; they are not app failures.
    if (/GPU stall|GL_CLOSE_PATH|WebGL: (CONTEXT_LOST|INVALID_OPERATION: delete)/i.test(t)) return;
    errors.push(t);
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

export async function gfxSettled(page: Page): Promise<string> {
  await page.waitForFunction(() => document.documentElement.dataset.gfx !== 'pending', null, { timeout: 15_000 });
  return page.evaluate(() => document.documentElement.dataset.gfx!);
}

export const disableWebGL2 = () => {
  const orig = HTMLCanvasElement.prototype.getContext;
  const patched = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    if (type === 'webgl2') return null;
    return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
  };
  HTMLCanvasElement.prototype.getContext = patched as typeof orig;
};

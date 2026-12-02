/**
 * Typography motion. Headings keep their real text for assistive technology
 * (aria-label on the heading); the per-character spans are aria-hidden.
 */

/** Split a heading into words and characters, each character indexed for CSS-driven reveals. */
export function splitHeading(el: HTMLElement): void {
  if (el.dataset.splitDone) return;
  const text = el.textContent ?? '';
  el.setAttribute('aria-label', text);
  const chars = [...text];
  const n = chars.filter((c) => c !== ' ').length;
  const frag = document.createDocumentFragment();
  let i = 0;
  for (const [wi, word] of text.split(' ').entries()) {
    if (wi > 0) frag.append(' ');
    const w = document.createElement('span');
    w.className = 'w';
    w.setAttribute('aria-hidden', 'true');
    for (const ch of [...word]) {
      const s = document.createElement('span');
      s.className = 'ch';
      s.textContent = ch;
      s.style.setProperty('--i', String(i++));
      w.append(s);
    }
    frag.append(w);
  }
  el.style.setProperty('--n', String(Math.max(1, n)));
  el.replaceChildren(frag);
  el.dataset.splitDone = '1';
}

/** Index the hero letters for the staggered entrance. */
export function indexLetters(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-kinetic]').forEach((word) => {
    word.querySelectorAll<HTMLElement>('span').forEach((s, i) => s.style.setProperty('--i', String(i)));
  });
}

/**
 * The hero's back word must sit *behind* the WebGL canvas while the rest of
 * the stage sits in front of it. A sticky stage is its own stacking context,
 * so we mount an aria-hidden clone in a fixed layer beneath the canvas and
 * move it with the stage.
 */
export class Backdrop {
  readonly el: HTMLDivElement;
  private source: HTMLElement;
  private stage: HTMLElement;
  private last = '';

  constructor(source: HTMLElement, stage: HTMLElement) {
    this.source = source;
    this.stage = stage;
    this.el = document.createElement('div');
    this.el.className = 'backdrop chapter--light';
    this.el.setAttribute('aria-hidden', 'true');
    const clone = source.cloneNode(true) as HTMLElement;
    this.el.append(clone);
    document.body.insertBefore(this.el, document.getElementById('gl'));
    stage.style.setProperty('--back-in-flow', 'hidden');
  }

  /**
   * Follow the stage's on-screen position. `top` is computed from scroll
   * metrics by the caller, so no layout is read inside the frame loop.
   */
  update(top: number): void {
    const t = top > -window.innerHeight * 1.2 ? `translate3d(0, ${top.toFixed(1)}px, 0)` : 'translate3d(0, -200vh, 0)';
    if (t !== this.last) {
      this.el.style.transform = t;
      this.last = t;
    }
  }

  dispose(): void {
    this.el.remove();
    this.stage.style.removeProperty('--back-in-flow');
    void this.source;
  }
}

/**
 * Scroll velocity → typographic width. Fast scrolling compresses display type
 * (font-stretch 100% → 75%); it relaxes back with a spring-like damping.
 */
export class Kinetic {
  private v = 0;
  private lastWritten = -1;
  update(scrollVelocity: number, dt: number, enabled: boolean): void {
    const target = enabled ? Math.min(1, Math.abs(scrollVelocity) / 4000) : 0;
    const rate = target > this.v ? 12 : 3.5;
    this.v += (target - this.v) * (1 - Math.exp(-rate * dt));
    const q = Math.round(this.v * 100) / 100;
    if (q !== this.lastWritten) {
      document.documentElement.style.setProperty('--vel', String(q));
      this.lastWritten = q;
    }
  }
}

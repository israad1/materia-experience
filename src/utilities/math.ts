export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Hermite smoothstep, safe for edge0 > edge1. */
export const smoothstep = (e0: number, e1: number, x: number): number => {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Frame-rate independent exponential approach. `rate` is per second. */
export const damp = (current: number, target: number, rate: number, dt: number): number =>
  lerp(current, target, 1 - Math.exp(-rate * dt));

/** Remap x from [a,b] to [0,1], clamped. */
export const range = (x: number, a: number, b: number): number => clamp((x - a) / (b - a));

export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/**
 * Given a progress value and an ordered list of N keys, return the pair of
 * adjacent keys and the blend between them. Each segment holds the "from"
 * key for `hold` of its span before blending, so shapes read before morphing.
 */
export function segment(progress: number, count: number, hold = 0.35): { a: number; b: number; t: number } {
  if (count <= 1) return { a: 0, b: 0, t: 0 };
  const p = clamp(progress) * (count - 1);
  const a = Math.min(count - 2, Math.floor(p));
  const local = p - a;
  const t = easeInOutCubic(range(local, hold, 1));
  return { a, b: a + 1, t };
}

/** Section visibility: fraction of the viewport covered by [top, top+height]. */
export function coverage(top: number, height: number, scrollY: number, vh: number): number {
  const overlap = Math.min(top + height, scrollY + vh) - Math.max(top, scrollY);
  return clamp(overlap / vh);
}

/** Progress through a sticky section: 0 when its top meets the viewport top, 1 when its bottom meets the viewport bottom. */
export function stickyProgress(top: number, height: number, scrollY: number, vh: number): number {
  const span = height - vh;
  if (span <= 0) return scrollY >= top ? 1 : 0;
  return clamp((scrollY - top) / span);
}

import { describe, expect, it } from 'vitest';
import { CHAPTERS, direct, type ChapterId, type Metrics } from '../../src/app/director';

const metrics = (cov: Partial<Record<ChapterId, [number, number]>>, vw = 1440, vh = 900): Metrics => ({
  vw,
  vh,
  chapters: Object.fromEntries(CHAPTERS.map((id) => [id, { progress: cov[id]?.[0] ?? 0, coverage: cov[id]?.[1] ?? 0 }])) as Metrics['chapters'],
});

describe('scene director', () => {
  it('is a pure function: identical scroll gives identical frames (reversibility)', () => {
    const m = metrics({ crystallization: [0.42, 1] });
    expect(direct(m)).toEqual(direct(m));
  });

  it('crystallises monotonically with scroll and fully reverses', () => {
    const orders = [0, 0.2, 0.4, 0.6, 0.8, 1].map((p) => direct(metrics({ crystallization: [p, 1] })).order);
    for (let i = 1; i < orders.length; i++) expect(orders[i]).toBeGreaterThanOrEqual(orders[i - 1]);
    expect(orders[0]).toBe(0);
    expect(orders.at(-1)).toBe(1);
  });

  it('shows the raymarched matter only where it belongs', () => {
    expect(direct(metrics({ genesis: [0, 1] })).matter.alpha).toBe(1);
    expect(direct(metrics({ liquid: [0.5, 1] })).matter.alpha).toBe(0);
    const lab = direct(metrics({ laboratory: [0, 1] }));
    expect(lab.matter.mode).toBe('lab');
    expect(lab.matter.alpha).toBe(1);
  });

  it('hands the crystal to the particles at the lattice', () => {
    const s = direct(metrics({ crystallization: [1, 0.5], dissolution: [0, 0.5] }));
    expect(s.particles.a).toBe('lattice');
    expect(s.particles.lockRotation).toBe(1);
    expect(s.matter.alpha).toBeCloseTo(0.5);
  });

  it('ends the dissolution on the equation and the singularity on the wordmark', () => {
    const d = direct(metrics({ dissolution: [1, 1] }));
    expect(d.particles.b).toBe('equation');
    expect(d.particles.blend).toBeCloseTo(1);
    const s = direct(metrics({ singularity: [1, 1] }));
    expect(s.particles.b).toBe('wordmark');
    expect(s.particles.glow).toBe(0);
  });

  it('keeps the singularity flare gradual (no flashing)', () => {
    let maxStep = 0;
    let prev = 0;
    for (let i = 0; i <= 400; i++) {
      const f = direct(metrics({ singularity: [i / 400, 1] })).flare;
      maxStep = Math.max(maxStep, Math.abs(f - prev));
      prev = f;
    }
    // Over 400 scroll steps the light never jumps by more than 2.5% at once.
    expect(maxStep).toBeLessThan(0.025);
  });

  it('blends the background by coverage', () => {
    const s = direct(metrics({ genesis: [1, 0.5], crystallization: [0, 0.5] }));
    expect(s.background[0]).toBeGreaterThan(0.7);
    const dark = direct(metrics({ liquid: [0.5, 1] }));
    expect(dark.background[0]).toBeLessThan(0.05);
  });

  it('keeps text formations inside narrow viewports', () => {
    const s = direct(metrics({ singularity: [1, 1] }, 390, 844));
    const pxPerUnit = (1.75 * 844 * s.particles.view.scale) / s.particles.view.camDist;
    expect(5.6 * pxPerUnit).toBeLessThanOrEqual(390);
  });
});

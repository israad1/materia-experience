import { describe, expect, it } from 'vitest';
import { EV_A3_TO_GPA, energy, fitEos, levenbergMarquardt, parseXY, pressure, type EosKind } from '../../../src/sci/eos';
import { gaussian, rng } from '../../../src/sci/rng';

const KINDS: EosKind[] = ['bm3', 'vinet', 'murnaghan'];
const P = { E0: -8.3, V0: 16.5, B0: 160, B1: 4.6 };

describe('equations of state', () => {
  it('P = −dE/dV for every form', () => {
    for (const k of KINDS)
      for (const V of [13, 15, 16.5, 18, 20]) {
        const h = 1e-5;
        const dE = (energy(k, V + h, P.E0, P.V0, P.B0, P.B1) - energy(k, V - h, P.E0, P.V0, P.B0, P.B1)) / (2 * h);
        expect(pressure(k, V, P.V0, P.B0, P.B1)).toBeCloseTo(-dE * EV_A3_TO_GPA, 4);
      }
  });
  it('has E(V0) = E0, P(V0) = 0, B(V0) = B0 and dB/dP = B0′ at V0', () => {
    for (const k of KINDS) {
      expect(energy(k, P.V0, P.E0, P.V0, P.B0, P.B1)).toBeCloseTo(P.E0, 10);
      expect(pressure(k, P.V0, P.V0, P.B0, P.B1)).toBeCloseTo(0, 10);
      const B = (V: number) => {
        const h = 1e-4;
        return -V * (pressure(k, V + h, P.V0, P.B0, P.B1) - pressure(k, V - h, P.V0, P.B0, P.B1)) / (2 * h);
      };
      expect(B(P.V0)).toBeCloseTo(P.B0, 3);
      const h = 1e-3;
      const dBdP = (B(P.V0 - h) - B(P.V0 + h)) / (pressure(k, P.V0 - h, P.V0, P.B0, P.B1) - pressure(k, P.V0 + h, P.V0, P.B0, P.B1));
      expect(dBdP).toBeCloseTo(P.B1, 2);
    }
  });
  it('the three forms agree to first order near V0 and diverge under strong compression', () => {
    const near = KINDS.map((k) => pressure(k, P.V0 * 0.995, P.V0, P.B0, P.B1));
    expect(Math.max(...near) - Math.min(...near)).toBeLessThan(0.01);
    const far = KINDS.map((k) => pressure(k, P.V0 * 0.6, P.V0, P.B0, P.B1));
    expect(Math.max(...far) - Math.min(...far)).toBeGreaterThan(5);
  });
});

describe('fitting', () => {
  it('Levenberg–Marquardt recovers an exponential decay', () => {
    const xs = Array.from({ length: 30 }, (_, i) => i / 5);
    const ys = xs.map((x) => 3 * Math.exp(-0.7 * x) + 0.5);
    const f = levenbergMarquardt((p, x) => p[0] * Math.exp(-p[1] * x) + p[2], xs, ys, [1, 0.1, 0]);
    expect(f.params[0]).toBeCloseTo(3, 6);
    expect(f.params[1]).toBeCloseTo(0.7, 6);
    expect(f.params[2]).toBeCloseTo(0.5, 6);
  });
  for (const k of KINDS) {
    it(`recovers ${k} parameters from exact E–V and P–V data`, () => {
      const V = Array.from({ length: 11 }, (_, i) => P.V0 * (0.9 + 0.02 * i));
      const ev = fitEos(k, 'ev', V, V.map((v) => energy(k, v, P.E0, P.V0, P.B0, P.B1)));
      expect(ev.V0).toBeCloseTo(P.V0, 4);
      expect(ev.B0).toBeCloseTo(P.B0, 1);
      expect(ev.B1).toBeCloseTo(P.B1, 2);
      expect(ev.E0!).toBeCloseTo(P.E0, 6);
      const Vp = Array.from({ length: 12 }, (_, i) => P.V0 * (1 - 0.03 * i));
      const pv = fitEos(k, 'pv', Vp, Vp.map((v) => pressure(k, v, P.V0, P.B0, P.B1)));
      expect(pv.V0).toBeCloseTo(P.V0, 4);
      expect(pv.B0).toBeCloseTo(P.B0, 2);
      expect(pv.B1).toBeCloseTo(P.B1, 3);
    });
  }
  it('standard errors from the covariance are honest: the true value lies within ~3σ on noisy data', () => {
    const g = gaussian(rng(123));
    let inside = 0;
    for (let trial = 0; trial < 20; trial++) {
      const V = Array.from({ length: 14 }, (_, i) => P.V0 * (1 - 0.025 * i));
      const Pn = V.map((v) => pressure('bm3', v, P.V0, P.B0, P.B1) + 0.5 * g());
      const f = fitEos('bm3', 'pv', V, Pn);
      if (Math.abs(f.B0 - P.B0) < 3 * f.stderr[1]) inside++;
    }
    expect(inside).toBeGreaterThanOrEqual(18);
  });
  it('parses CSV and whitespace data, skipping headers and comments', () => {
    const r = parseXY('V,E\n# comment\n10, -1\n11\t-1.5\n12 -1.2\nbad line');
    expect(r.x).toEqual([10, 11, 12]);
    expect(r.y).toEqual([-1, -1.5, -1.2]);
    expect(r.skipped).toBe(2);
  });
});

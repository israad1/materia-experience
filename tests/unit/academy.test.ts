import { describe, expect, it } from 'vitest';
import { LESSONS } from '../../src/platform/academy/lessons';
import { density, dSpacing, latticeFromParams } from '../../src/sci/structure';
import { CATALOG } from '../../src/sci/catalog';

// Recompute every problem answer independently.
const h = 6.62607015e-34, me = 9.1093837015e-31, eV = 1.602176634e-19, kB = 8.617333262e-5, hbar = 6.582119569e-16;
const si = latticeFromParams(5.431, 5.431, 5.431, 90, 90, 90);
const d111 = dSpacing(si, 1, 1, 1);
const expected: Record<string, number> = {
  'crystals-p1': d111,
  'crystals-p2': (2 * Math.asin(1.5406 / (2 * d111)) * 180) / Math.PI,
  'crystals-p3': Math.PI / (3 * Math.SQRT2),
  'crystals-p4': density(CATALOG.find((c) => c.id === 'nacl')!.structure)!,
  'potentials-p1': 2 ** (1 / 6) * 3.405,
  'potentials-p2': 1.5 * kB * 300,
  'eos-p1': (1 + (4 * 20) / 160) ** -0.25,
  'quantum-p1': h ** 2 / (8 * me * 1e-18) / eV,
  'quantum-p2': 1239.84198 / (13.605693122994 * 0.75),
  'bands-p1': 4,
  'bands-p2': (3 * 2.7 * 1.42e-10) / (2 * hbar),
  'diffusion-p1': Math.sqrt(6 * 2.3e-9 * 1e-9) * 1e9,
  'boltzmann-p1': Math.exp(-0.1 / (kB * 300)),
};

describe('academy', () => {
  it('every problem answer matches an independent calculation within its tolerance', () => {
    let n = 0;
    for (const l of LESSONS)
      l.problems.forEach((p, i) => {
        const key = `${l.id}-p${i + 1}`;
        expect(expected[key], key).toBeDefined();
        expect(Math.abs(p.answer - expected[key]) / Math.abs(expected[key]), key).toBeLessThan(p.tol / 2);
        n++;
      });
    expect(n).toBe(Object.keys(expected).length);
  });
  it('lesson ids are unique and every lesson links to a lab', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) expect(l.labs.length).toBeGreaterThan(0);
  });
});

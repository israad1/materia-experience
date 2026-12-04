import { describe, expect, it } from 'vitest';
import { LJSystem, RDF, clampParams, lj, tailCorrections } from '../../../src/sci/md';
import { linearFit } from '../../../src/sci/linalg';

describe('Lennard-Jones pair potential', () => {
  it('has its minimum −ε at r = 2^(1/6)σ and crosses zero at σ', () => {
    const rmin = 2 ** (1 / 6);
    expect(lj(rmin * rmin).u).toBeCloseTo(-1, 12);
    expect(lj(rmin * rmin).fOverR).toBeCloseTo(0, 10);
    expect(lj(1).u).toBeCloseTo(0, 12);
  });
  it('force equals −dU/dr (central differences)', () => {
    for (const r of [0.95, 1.1, 1.5, 2.2]) {
      const h = 1e-6;
      const dU = (lj((r + h) ** 2).u - lj((r - h) ** 2).u) / (2 * h);
      expect(lj(r * r).fOverR * r).toBeCloseTo(-dU, 6);
    }
  });
  it('tail corrections match the analytic integrals', () => {
    // Numerical ∫ from rc to ∞ of 2πρ r² U(r) dr
    const rho = 0.8, rc = 2.5;
    let e = 0;
    for (let r = rc; r < 60; r += 1e-4) e += 2 * Math.PI * rho * r * r * lj(r * r).u * 1e-4;
    expect(tailCorrections(rho, rc).energyPerParticle).toBeCloseTo(e, 4);
  });
});

describe('LJ molecular dynamics', () => {
  it('builds an FCC start at the requested density and temperature with zero momentum', () => {
    const s = new LJSystem({ cells: 3, density: 0.8, temperature: 1.2, seed: 7 });
    expect(s.N).toBe(108);
    expect(s.N / s.volume()).toBeCloseTo(0.8, 12);
    expect(s.temperature()).toBeCloseTo(1.2, 10);
    for (const m of s.momentum()) expect(Math.abs(m)).toBeLessThan(1e-10);
  });

  it('total force on each atom is −∇U (finite differences of the full system energy)', () => {
    const s = new LJSystem({ cells: 2, density: 0.9, temperature: 1, seed: 3, shift: true });
    for (let k = 0; k < 50; k++) s.step(); // disorder the lattice
    s.computeForces();
    const f = Array.from(s.f);
    const h = 1e-6;
    for (const idx of [0, 4, 17, 31 * 3 + 2]) {
      const x = s.x[idx];
      s.x[idx] = x + h;
      s.computeForces();
      const up = s.potential;
      s.x[idx] = x - h;
      s.computeForces();
      const dn = s.potential;
      s.x[idx] = x;
      expect(f[idx]).toBeCloseTo(-(up - dn) / (2 * h), 5);
    }
  });

  it('conserves energy and momentum in NVE (shifted potential, Δt = 0.002)', () => {
    const s = new LJSystem({ cells: 3, density: 0.8, temperature: 1, dt: 0.002, seed: 11 });
    for (let k = 0; k < 200; k++) s.step();
    const e0 = s.total();
    let maxDev = 0;
    for (let k = 0; k < 1500; k++) {
      s.step();
      maxDev = Math.max(maxDev, Math.abs(s.total() - e0));
    }
    expect(maxDev / s.N).toBeLessThan(2e-3);
    for (const m of s.momentum()) expect(Math.abs(m)).toBeLessThan(1e-9);
  });

  // The shifted potential still has a force jump at r_c, which adds a small first-order term;
  // with r_c = 2.5σ the observed ratio is 3.1–4.1 (pure Δt² gives 4). See docs/VALIDATION.md.
  it('energy fluctuations shrink about as Δt² (velocity Verlet is second order)', () => {
    const fluct = (dt: number) => {
      const s = new LJSystem({ cells: 4, density: 0.8, temperature: 1, dt, seed: 5 });
      const e: number[] = [];
      const steps = Math.round(2 / dt);
      for (let k = 0; k < steps; k++) {
        s.step();
        e.push(s.total());
      }
      const mean = e.reduce((a, b) => a + b, 0) / e.length;
      return Math.sqrt(e.reduce((a, b) => a + (b - mean) ** 2, 0) / e.length);
    };
    const ratio = fluct(0.004) / fluct(0.002);
    expect(ratio).toBeGreaterThan(3);
    expect(ratio).toBeLessThan(5);
  });

  it('is reproducible from its seed', () => {
    const a = new LJSystem({ seed: 42, cells: 2 });
    const b = new LJSystem({ seed: 42, cells: 2 });
    for (let k = 0; k < 20; k++) {
      a.step();
      b.step();
    }
    expect(Array.from(a.x)).toEqual(Array.from(b.x));
  });

  it('Langevin (NVT) holds the bath temperature on average', () => {
    const s = new LJSystem({ cells: 3, density: 0.6, temperature: 1.5, ensemble: 'nvt', friction: 2, seed: 9 });
    for (let k = 0; k < 600; k++) s.step();
    let t = 0;
    const n = 1500;
    for (let k = 0; k < n; k++) {
      s.step();
      t += s.temperature();
    }
    expect(t / n).toBeGreaterThan(1.42);
    expect(t / n).toBeLessThan(1.58);
  });

  it('approaches the ideal gas, P = ρT, at low density', () => {
    const s = new LJSystem({ cells: 3, density: 0.01, temperature: 2, ensemble: 'nvt', seed: 2 });
    let p = 0;
    for (let k = 0; k < 400; k++) s.step();
    for (let k = 0; k < 400; k++) {
      s.step();
      p += s.pressure();
    }
    expect(p / 400 / (0.01 * 2)).toBeGreaterThan(0.9);
    expect(p / 400 / (0.01 * 2)).toBeLessThan(1.1);
  });

  it('g(r) tends to 1 at large r and shows ~12 neighbours in a dense liquid; MSD grows linearly', () => {
    const s = new LJSystem({ cells: 4, density: 0.8, temperature: 1.2, ensemble: 'nvt', seed: 4 });
    for (let k = 0; k < 1000; k++) s.step();
    const g = new RDF(s.L / 2, 60);
    s.markOrigin();
    const t: number[] = [];
    const msd: number[] = [];
    for (let k = 1; k <= 1000; k++) {
      s.step();
      if (k % 20 === 0) {
        g.sample(s);
        t.push(s.time);
        msd.push(s.msd());
      }
    }
    const { r, g: gr } = g.result();
    const tail = gr.filter((_, i) => r[i] > 0.8 * (s.L / 2));
    expect(tail.reduce((a, b) => a + b, 0) / tail.length).toBeCloseTo(1, 1);
    const cn = g.coordination()!;
    expect(cn.n).toBeGreaterThan(10);
    expect(cn.n).toBeLessThan(14);
    const fit = linearFit(t.slice(t.length / 2), msd.slice(msd.length / 2));
    expect(fit.r2).toBeGreaterThan(0.95);
    expect(fit.b / 6).toBeGreaterThan(0.01); // a liquid diffuses
  });

  it('clamps parameters into the supported range', () => {
    const p = clampParams({ cells: 99, density: -1, dt: 1, seed: 1.5 });
    expect(p.cells).toBe(6);
    expect(p.density).toBe(0.01);
    expect(p.dt).toBe(0.02);
    expect(p.seed).toBe(1);
  });
});

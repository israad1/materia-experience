/**
 * Benchmarks that run live in the reader's browser. Each compares a MATERIA computation against an
 * exact result or a cited reference value, with an explicit tolerance. The same checks (and more)
 * run in the unit-test suite; see docs/VALIDATION.md.
 */
import { CATALOG } from '../../sci/catalog';
import { fitEos, pressure } from '../../sci/eos';
import { LJSystem, lj } from '../../sci/md';
import { rng, gaussian } from '../../sci/rng';
import { barrierTransmission, boxEnergy, jacobiEigenvalues, meanRadius, radialR, ringHamiltonian } from '../../sci/quantum';
import { coordination, density, dSpacing, parseCIF, toCIF } from '../../sci/structure';

export interface Check {
  area: string;
  name: string;
  reference: string;
  tolerance: string;
  run: () => { value: string; pass: boolean };
}

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
const sig = (x: number, d = 6) => Number(x.toPrecision(d)).toString();

/** Simpson's rule on [a, b] with n (even) intervals. */
function simpson(f: (x: number) => number, a: number, b: number, n = 4000): number {
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return (s * h) / 3;
}

const get = (id: string) => CATALOG.find((c) => c.id === id)!.structure;

export const CHECKS: Check[] = [
  {
    area: 'Molecular dynamics',
    name: 'Lennard-Jones minimum at r = 2^(1/6) σ with depth −ε',
    reference: 'Exact',
    tolerance: '|U + 1| < 1e−12',
    run: () => {
      const u = lj(2 ** (1 / 3)).u;
      return { value: `U = ${sig(u, 12)}`, pass: Math.abs(u + 1) < 1e-12 };
    },
  },
  {
    area: 'Molecular dynamics',
    name: 'Energy conservation, NVE, 256 atoms, Δt = 0.002, 2000 steps',
    reference: 'Symplectic integrator: bounded drift',
    tolerance: '|ΔE/E| < 1e−3',
    run: () => {
      const s = new LJSystem({ cells: 4, density: 0.8, temperature: 1, dt: 0.002, ensemble: 'nve', seed: 3 });
      const e0 = s.total();
      let worst = 0;
      for (let i = 0; i < 2000; i++) {
        s.step();
        if (i % 50 === 0) worst = Math.max(worst, Math.abs((s.total() - e0) / e0));
      }
      return { value: `max |ΔE/E| = ${worst.toExponential(2)}`, pass: worst < 1e-3 };
    },
  },
  {
    area: 'Equations of state',
    name: 'Vinet fit recovers B₀ from noisy synthetic P–V data',
    reference: 'Generating parameters V₀ = 74.7 Å³, B₀ = 160 GPa, B₀′ = 4.2',
    tolerance: 'within 3 standard errors',
    run: () => {
      const g = gaussian(rng(11));
      const V = Array.from({ length: 16 }, (_, i) => 74.7 * (0.78 + (0.22 * i) / 15));
      const P = V.map((v) => pressure('vinet', v, 74.7, 160, 4.2) + 0.5 * g());
      const f = fitEos('vinet', 'pv', V, P);
      const z = Math.abs(f.B0 - 160) / f.stderr[1];
      return { value: `B₀ = ${sig(f.B0, 5)} ± ${sig(f.stderr[1], 3)} GPa (${sig(z, 2)} σ)`, pass: z < 3 };
    },
  },
  {
    area: 'Quantum',
    name: 'Hydrogen 3d radial function: normalisation and ⟨r⟩',
    reference: '⟨r⟩ = (3n² − l(l+1))/2 = 10.5 a₀',
    tolerance: 'relative 1e−6',
    run: () => {
      const norm = simpson((r) => r * r * radialR(3, 2, r) ** 2, 0, 120);
      const mean = simpson((r) => r ** 3 * radialR(3, 2, r) ** 2, 0, 120);
      return { value: `∫r²R² = ${sig(norm, 9)}, ⟨r⟩ = ${sig(mean, 9)} a₀`, pass: rel(norm, 1) < 1e-6 && rel(mean, meanRadius(3, 2)) < 1e-6 };
    },
  },
  {
    area: 'Quantum',
    name: 'Ring of 12 sites: Jacobi eigenvalues equal −2t cos(2πj/N)',
    reference: 'Exact (Bloch)',
    tolerance: 'max error < 1e−10',
    run: () => {
      const ev = jacobiEigenvalues(ringHamiltonian(12, 0, 1)).sort((a, b) => a - b);
      const ex = Array.from({ length: 12 }, (_, j) => -2 * Math.cos((2 * Math.PI * j) / 12)).sort((a, b) => a - b);
      const err = Math.max(...ev.map((e, i) => Math.abs(e - ex[i])));
      return { value: `max error ${err.toExponential(1)}`, pass: err < 1e-10 };
    },
  },
  {
    area: 'Quantum',
    name: 'Rectangular barrier: transmission at E = V₀ (limit formula)',
    reference: 'T = 1/(1 + m V₀ a²/2ħ²) = 1/(1 + V₀a²/2) in atomic units',
    tolerance: 'relative 1e−4',
    run: () => {
      const T = barrierTransmission(1 + 1e-9, 1, 1.5);
      const ex = 1 / (1 + (1 * 1.5 * 1.5) / 2);
      return { value: `T = ${sig(T, 7)} (exact ${sig(ex, 7)})`, pass: rel(T, ex) < 1e-4 };
    },
  },
  {
    area: 'Quantum',
    name: 'Particle in a box: E₂/E₁ = 4',
    reference: 'Exact',
    tolerance: '1e−12',
    run: () => {
      const r = boxEnergy(2, 3) / boxEnergy(1, 3);
      return { value: `E₂/E₁ = ${sig(r, 12)}`, pass: Math.abs(r - 4) < 1e-12 };
    },
  },
  {
    area: 'Structures',
    name: 'Densities of curated crystals vs handbook values',
    reference: 'CRC Handbook: Si 2.329, Cu 8.96, NaCl 2.165, Au 19.3 g/cm³',
    tolerance: 'relative 1%',
    run: () => {
      const ref: [string, number][] = [['si', 2.329], ['cu', 8.96], ['nacl', 2.165], ['au', 19.3]];
      const worst = Math.max(...ref.map(([id, r]) => rel(density(get(id))!, r)));
      return { value: `worst deviation ${(100 * worst).toFixed(2)}%`, pass: worst < 0.01 };
    },
  },
  {
    area: 'Structures',
    name: 'Coordination numbers: Si 4, NaCl 6, CsCl 8, Cu 12',
    reference: 'Crystal-chemical definitions',
    tolerance: 'exact',
    run: () => {
      const n = ['si', 'nacl', 'cscl', 'cu'].map((id) => coordination(get(id), 0).n);
      return { value: n.join(', '), pass: n.join() === '4,6,8,12' };
    },
  },
  {
    area: 'Structures',
    name: 'Si d(111) = a/√3 and CIF export round trip',
    reference: 'a = 5.431 Å, d = 3.13559 Å',
    tolerance: 'relative 1e−9',
    run: () => {
      const s = get('si');
      const d = dSpacing(s.lattice!, 1, 1, 1);
      const back = parseCIF(toCIF(s));
      return { value: `d = ${sig(d, 8)} Å; ${back.atoms.length} atoms after round trip`, pass: rel(d, 5.431 / Math.sqrt(3)) < 1e-9 && back.atoms.length === 8 };
    },
  },
];

/**
 * Educational molecular dynamics: Lennard-Jones particles in a periodic cube.
 *
 * Reduced units throughout: length σ, energy ε, mass m, time τ = σ√(m/ε),
 * temperature ε/k_B, pressure ε/σ³, number density 1/σ³.
 *
 *   U(r) = 4[(1/r)¹² − (1/r)⁶]           for r < r_c (optionally shifted so U(r_c) = 0)
 *   F(r) = −dU/dr · r̂ = 24[2(1/r)¹³ − (1/r)⁷] r̂
 *
 * Integrator: velocity Verlet (NVE), or BAOAB Langevin splitting (NVT), which samples
 * the canonical ensemble with a weak-coupling error of O(Δt²).
 * Periodic boundaries use the minimum-image convention, valid while r_c ≤ L/2.
 *
 * This is a model fluid. It describes noble gases (argon) qualitatively, not
 * arbitrary materials.
 */
import { gaussian, rng } from './rng';

export type Ensemble = 'nve' | 'nvt';

export interface MDParams {
  /** FCC cells per box edge: N = 4·cells³. */
  cells: number;
  /** Number density ρ* = Nσ³/V. */
  density: number;
  /** Initial (NVE) or bath (NVT) temperature T*. */
  temperature: number;
  /** Time step Δt*. */
  dt: number;
  /** Cutoff radius r_c*. Clamped to L/2. */
  cutoff: number;
  /** Shift the potential so it is continuous at r_c. Improves NVE energy conservation. */
  shift: boolean;
  ensemble: Ensemble;
  /** Langevin friction γ (1/τ), NVT only. */
  friction: number;
  seed: number;
}

export const DEFAULT_MD: MDParams = {
  cells: 4,
  density: 0.8,
  temperature: 1.0,
  dt: 0.005,
  cutoff: 2.5,
  shift: true,
  ensemble: 'nve',
  friction: 1,
  seed: 1,
};

export const MD_LIMITS = {
  cells: [2, 6],
  density: [0.01, 1.2],
  temperature: [0.05, 5],
  dt: [0.0005, 0.02],
  cutoff: [1.5, 4],
  friction: [0.05, 10],
} as const;

export function clampParams(p: Partial<MDParams>): MDParams {
  const q = { ...DEFAULT_MD, ...p };
  const c = (v: number, [lo, hi]: readonly [number, number]) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
  return {
    cells: Math.round(c(q.cells, MD_LIMITS.cells)),
    density: c(q.density, MD_LIMITS.density),
    temperature: c(q.temperature, MD_LIMITS.temperature),
    dt: c(q.dt, MD_LIMITS.dt),
    cutoff: c(q.cutoff, MD_LIMITS.cutoff),
    shift: q.shift !== false,
    ensemble: q.ensemble === 'nvt' ? 'nvt' : 'nve',
    friction: c(q.friction, MD_LIMITS.friction),
    seed: Number.isInteger(q.seed) ? q.seed >>> 0 : 1,
  };
}

/** Pair potential and the force factor F(r)/r, for a squared distance. */
export function lj(r2: number): { u: number; fOverR: number } {
  const ir2 = 1 / r2;
  const ir6 = ir2 * ir2 * ir2;
  return { u: 4 * ir6 * (ir6 - 1), fOverR: 24 * ir2 * ir6 * (2 * ir6 - 1) };
}

/** Long-range corrections for a truncated (unshifted) potential, assuming g(r) = 1 beyond r_c. */
export function tailCorrections(rho: number, rc: number): { energyPerParticle: number; pressure: number } {
  const i3 = rc ** -3;
  const i9 = i3 ** 3;
  return {
    energyPerParticle: (8 / 3) * Math.PI * rho * (i9 / 3 - i3),
    pressure: (16 / 3) * Math.PI * rho * rho * ((2 / 3) * i9 - i3),
  };
}

export class LJSystem {
  readonly p: MDParams;
  readonly N: number;
  readonly L: number;
  readonly rc: number;
  /** Positions wrapped into [0, L). */
  readonly x: Float64Array;
  /** Unwrapped positions, for mean square displacement. */
  readonly u: Float64Array;
  readonly v: Float64Array;
  readonly f: Float64Array;
  /** Reference positions for MSD (unwrapped, at the last reset of the clock). */
  readonly x0: Float64Array;
  potential = 0;
  /** Σ r·F over pairs. */
  virial = 0;
  time = 0;
  steps = 0;
  private readonly uShift: number;
  private readonly gauss: () => number;

  constructor(params: Partial<MDParams> = {}) {
    this.p = clampParams(params);
    const n = this.p.cells;
    this.N = 4 * n ** 3;
    this.L = Math.cbrt(this.N / this.p.density);
    this.rc = Math.min(this.p.cutoff, this.L / 2);
    this.uShift = this.p.shift ? lj(this.rc * this.rc).u : 0;
    this.x = new Float64Array(3 * this.N);
    this.u = new Float64Array(3 * this.N);
    this.v = new Float64Array(3 * this.N);
    this.f = new Float64Array(3 * this.N);
    this.x0 = new Float64Array(3 * this.N);
    this.gauss = gaussian(rng(this.p.seed));

    // Face-centred cubic lattice: the stable LJ crystal, and a start with no overlaps.
    const a = this.L / n;
    const basis = [
      [0, 0, 0],
      [0.5, 0.5, 0],
      [0.5, 0, 0.5],
      [0, 0.5, 0.5],
    ];
    let k = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        for (let l = 0; l < n; l++)
          for (const b of basis) {
            this.x[k] = (i + b[0] + 0.25) * a;
            this.x[k + 1] = (j + b[1] + 0.25) * a;
            this.x[k + 2] = (l + b[2] + 0.25) * a;
            k += 3;
          }
    this.u.set(this.x);
    this.x0.set(this.x);

    // Maxwell–Boltzmann velocities, zero total momentum, rescaled to exactly T.
    for (let i = 0; i < 3 * this.N; i++) this.v[i] = this.gauss();
    this.removeDrift();
    const s = Math.sqrt(this.p.temperature / this.temperature());
    for (let i = 0; i < 3 * this.N; i++) this.v[i] *= s;
    this.computeForces();
  }

  /** Degrees of freedom: total momentum is conserved (3 constraints) only without a thermostat. */
  get dof(): number {
    return this.p.ensemble === 'nve' ? 3 * this.N - 3 : 3 * this.N;
  }

  removeDrift(): void {
    for (let d = 0; d < 3; d++) {
      let m = 0;
      for (let i = d; i < 3 * this.N; i += 3) m += this.v[i];
      m /= this.N;
      for (let i = d; i < 3 * this.N; i += 3) this.v[i] -= m;
    }
  }

  /** Forces, potential energy and virial with minimum-image periodic boundaries. O(N²). */
  computeForces(): void {
    const { x, f, N, L } = this;
    const rc2 = this.rc * this.rc;
    const half = L / 2;
    f.fill(0);
    let pot = 0;
    let vir = 0;
    for (let i = 0; i < N; i++) {
      const xi = x[3 * i], yi = x[3 * i + 1], zi = x[3 * i + 2];
      let fxi = 0, fyi = 0, fzi = 0;
      for (let j = i + 1; j < N; j++) {
        let dx = xi - x[3 * j];
        let dy = yi - x[3 * j + 1];
        let dz = zi - x[3 * j + 2];
        if (dx > half) dx -= L; else if (dx < -half) dx += L;
        if (dy > half) dy -= L; else if (dy < -half) dy += L;
        if (dz > half) dz -= L; else if (dz < -half) dz += L;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= rc2) continue;
        const ir2 = 1 / r2;
        const ir6 = ir2 * ir2 * ir2;
        pot += 4 * ir6 * (ir6 - 1) - this.uShift;
        const w = 24 * ir6 * (2 * ir6 - 1); // r·F for this pair
        vir += w;
        const fr = w * ir2;
        fxi += fr * dx; fyi += fr * dy; fzi += fr * dz;
        f[3 * j] -= fr * dx; f[3 * j + 1] -= fr * dy; f[3 * j + 2] -= fr * dz;
      }
      f[3 * i] += fxi; f[3 * i + 1] += fyi; f[3 * i + 2] += fzi;
    }
    this.potential = pot;
    this.virial = vir;
  }

  private drift(h: number): void {
    const { x, u, v, L } = this;
    for (let i = 0; i < x.length; i++) {
      const d = h * v[i];
      u[i] += d;
      let y = x[i] + d;
      y -= L * Math.floor(y / L);
      x[i] = y;
    }
  }

  private kick(h: number): void {
    const { v, f } = this;
    for (let i = 0; i < v.length; i++) v[i] += h * f[i];
  }

  /** Advance one time step. */
  step(): void {
    const dt = this.p.dt;
    if (this.p.ensemble === 'nve') {
      this.kick(dt / 2);
      this.drift(dt);
      this.computeForces();
      this.kick(dt / 2);
    } else {
      // BAOAB (Leimkuhler & Matthews 2013).
      this.kick(dt / 2);
      this.drift(dt / 2);
      const c1 = Math.exp(-this.p.friction * dt);
      const c2 = Math.sqrt((1 - c1 * c1) * this.p.temperature);
      for (let i = 0; i < this.v.length; i++) this.v[i] = c1 * this.v[i] + c2 * this.gauss();
      this.drift(dt / 2);
      this.computeForces();
      this.kick(dt / 2);
    }
    this.time += dt;
    this.steps++;
  }

  kinetic(): number {
    let s = 0;
    for (let i = 0; i < this.v.length; i++) s += this.v[i] * this.v[i];
    return s / 2;
  }

  temperature(): number {
    return (2 * this.kinetic()) / this.dof;
  }

  total(): number {
    return this.kinetic() + this.potential;
  }

  volume(): number {
    return this.L ** 3;
  }

  /** Instantaneous virial pressure P = ρT + ⟨Σ r·F⟩/3V (no tail correction). */
  pressure(): number {
    return (this.N * this.temperature() + this.virial / 3) / this.volume();
  }

  momentum(): [number, number, number] {
    const m: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < this.v.length; i++) m[i % 3] += this.v[i];
    return m;
  }

  /** Mean square displacement from the reference configuration. */
  msd(): number {
    let s = 0;
    for (let i = 0; i < this.u.length; i++) s += (this.u[i] - this.x0[i]) ** 2;
    return s / this.N;
  }

  /** Restart the MSD clock (e.g. after equilibration). */
  markOrigin(): void {
    this.x0.set(this.u);
  }
}

/** Accumulates the radial distribution function g(r) out to L/2. */
export class RDF {
  readonly bins: Float64Array;
  readonly dr: number;
  samples = 0;
  constructor(
    readonly rmax: number,
    readonly nbins = 100,
  ) {
    this.bins = new Float64Array(nbins);
    this.dr = rmax / nbins;
  }

  sample(s: LJSystem): void {
    const { x, N, L } = s;
    const half = L / 2;
    const rmax2 = this.rmax * this.rmax;
    for (let i = 0; i < N; i++)
      for (let j = i + 1; j < N; j++) {
        let dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2];
        if (dx > half) dx -= L; else if (dx < -half) dx += L;
        if (dy > half) dy -= L; else if (dy < -half) dy += L;
        if (dz > half) dz -= L; else if (dz < -half) dz += L;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 < rmax2) this.bins[Math.floor(Math.sqrt(r2) / this.dr)] += 2;
      }
    this.samples++;
    this.n = N;
    this.rho = N / L ** 3;
  }
  private n = 0;
  private rho = 0;

  /** [r, g(r)] at bin centres, normalised by the ideal-gas shell count. */
  result(): { r: number[]; g: number[] } {
    const r: number[] = [];
    const g: number[] = [];
    for (let k = 0; k < this.nbins; k++) {
      const r0 = k * this.dr, r1 = r0 + this.dr;
      const shell = ((4 * Math.PI) / 3) * (r1 ** 3 - r0 ** 3);
      r.push(r0 + this.dr / 2);
      g.push(this.samples ? this.bins[k] / (this.samples * this.n * this.rho * shell) : 0);
    }
    return { r, g };
  }

  /** Coordination number: 4πρ ∫ r² g(r) dr up to the first minimum after the main peak. */
  coordination(): { n: number; rmin: number } | null {
    const { r, g } = this.result();
    let peak = 0;
    for (let k = 1; k < g.length; k++) if (g[k] > g[peak]) peak = k;
    if (g[peak] < 1.2) return null;
    let min = peak;
    for (let k = peak + 1; k < g.length - 1; k++) {
      if (g[k] < g[min]) min = k;
      if (g[k] > g[min] + 0.15) break;
    }
    if (min === peak || min >= g.length - 2) return null;
    let n = 0;
    for (let k = 0; k <= min; k++) n += 4 * Math.PI * this.rho * r[k] ** 2 * g[k] * this.dr;
    return { n, rmin: r[min] };
  }
}

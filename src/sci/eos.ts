/**
 * Equations of state for solids, and nonlinear least-squares fitting.
 *
 * Units: volume V in Å³ (per atom or per cell, as given), energy E in eV,
 * pressure P in GPa. B₀ is the bulk modulus at V₀ and B₀′ = dB/dP at V₀.
 * Energies and pressures are linked by P = −dE/dV; 1 eV/Å³ = 160.21766 GPa.
 *
 * References:
 *  Birch, F. (1947) Phys. Rev. 71, 809. doi:10.1103/PhysRev.71.809
 *  Vinet, P. et al. (1987) J. Geophys. Res. 92, 9319. doi:10.1029/JB092iB09p09319
 *  Murnaghan, F. D. (1944) PNAS 30, 244. doi:10.1073/pnas.30.9.244
 */
import { invert } from './linalg';

export const EV_A3_TO_GPA = 160.21766208;

export type EosKind = 'bm3' | 'vinet' | 'murnaghan';

export const EOS_NAMES: Record<EosKind, string> = {
  bm3: 'Birch–Murnaghan (third order)',
  vinet: 'Vinet',
  murnaghan: 'Murnaghan',
};

/** E(V) in eV. B0 in GPa. */
export function energy(kind: EosKind, V: number, E0: number, V0: number, B0: number, B1: number): number {
  const B = B0 / EV_A3_TO_GPA; // eV/Å³
  switch (kind) {
    case 'bm3': {
      const e = (V0 / V) ** (2 / 3) - 1;
      return E0 + ((9 * V0 * B) / 16) * (e ** 3 * B1 + e ** 2 * (6 - 4 * (V0 / V) ** (2 / 3)));
    }
    case 'vinet': {
      const x = Math.cbrt(V / V0);
      const eta = 1.5 * (B1 - 1);
      return E0 + ((2 * B * V0) / (B1 - 1) ** 2) * (2 - (5 + 3 * B1 * (x - 1) - 3 * x) * Math.exp(-eta * (x - 1)));
    }
    case 'murnaghan':
      return E0 + ((B * V) / B1) * ((V0 / V) ** B1 / (B1 - 1) + 1) - (B * V0) / (B1 - 1);
  }
}

/** P(V) in GPa. */
export function pressure(kind: EosKind, V: number, V0: number, B0: number, B1: number): number {
  switch (kind) {
    case 'bm3': {
      const r = (V0 / V) ** (1 / 3);
      return 1.5 * B0 * (r ** 7 - r ** 5) * (1 + 0.75 * (B1 - 4) * (r * r - 1));
    }
    case 'vinet': {
      const x = Math.cbrt(V / V0);
      return ((3 * B0 * (1 - x)) / (x * x)) * Math.exp(1.5 * (B1 - 1) * (1 - x));
    }
    case 'murnaghan':
      return (B0 / B1) * ((V0 / V) ** B1 - 1);
  }
}

export interface FitResult {
  params: number[];
  stderr: number[];
  covariance: number[][];
  residuals: number[];
  rss: number;
  /** Residual standard deviation s = √(RSS/(n − p)). */
  s: number;
  r2: number;
  dof: number;
  iterations: number;
  converged: boolean;
}

/**
 * Levenberg–Marquardt with a central-difference Jacobian.
 * Covariance is s²(JᵀJ)⁻¹, valid for independent residuals of equal variance.
 */
export function levenbergMarquardt(
  model: (p: number[], x: number) => number,
  xs: number[],
  ys: number[],
  p0: number[],
  opts: { maxIter?: number; tol?: number; valid?: (p: number[]) => boolean } = {},
): FitResult {
  const maxIter = opts.maxIter ?? 200;
  const tol = opts.tol ?? 1e-12;
  const valid = opts.valid ?? (() => true);
  const n = xs.length;
  const m = p0.length;
  let p = [...p0];
  const resid = (q: number[]) => xs.map((x, i) => ys[i] - model(q, x));
  const sum2 = (r: number[]) => r.reduce((s, v) => s + v * v, 0);
  const jac = (q: number[]) => {
    const J = xs.map(() => new Array<number>(m).fill(0));
    for (let k = 0; k < m; k++) {
      const h = 1e-6 * Math.max(1e-3, Math.abs(q[k]));
      const a = [...q], b = [...q];
      a[k] += h;
      b[k] -= h;
      for (let i = 0; i < n; i++) J[i][k] = (model(a, xs[i]) - model(b, xs[i])) / (2 * h);
    }
    return J;
  };
  let r = resid(p);
  let cost = sum2(r);
  let lambda = 1e-3;
  let it = 0;
  let converged = false;
  for (; it < maxIter; it++) {
    const J = jac(p);
    const JtJ = Array.from({ length: m }, (_, a) => Array.from({ length: m }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
    const Jtr = Array.from({ length: m }, (_, a) => J.reduce((s, row, i) => s + row[a] * r[i], 0));
    let improved = false;
    for (let tries = 0; tries < 30; tries++) {
      const A = JtJ.map((row, a) => row.map((v, b) => (a === b ? v * (1 + lambda) + 1e-300 : v)));
      const inv = invert(A);
      if (!inv) {
        lambda *= 10;
        continue;
      }
      const delta = inv.map((row) => row.reduce((s, v, j) => s + v * Jtr[j], 0));
      const q = p.map((v, k) => v + delta[k]);
      if (!valid(q) || q.some((v) => !Number.isFinite(v))) {
        lambda *= 10;
        continue;
      }
      const rq = resid(q);
      const cq = sum2(rq);
      if (Number.isFinite(cq) && cq <= cost) {
        const rel = (cost - cq) / Math.max(cost, 1e-300);
        const step = Math.max(...delta.map((d, k) => Math.abs(d) / Math.max(1e-12, Math.abs(q[k]))));
        p = q;
        r = rq;
        cost = cq;
        lambda = Math.max(lambda / 10, 1e-12);
        improved = true;
        if (rel < tol || step < 1e-10) converged = true;
        break;
      }
      lambda *= 10;
    }
    if (!improved) {
      converged = true; // no downhill step exists: at a minimum within machine precision
      break;
    }
    if (converged) break;
  }
  const J = jac(p);
  const JtJ = Array.from({ length: m }, (_, a) => Array.from({ length: m }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
  const dof = n - m;
  const s2 = dof > 0 ? cost / dof : NaN;
  const inv = invert(JtJ);
  const covariance = inv ? inv.map((row) => row.map((v) => v * s2)) : JtJ.map((row) => row.map(() => NaN));
  const mean = ys.reduce((a, b) => a + b, 0) / n;
  const sst = ys.reduce((a, y) => a + (y - mean) ** 2, 0);
  return {
    params: p,
    stderr: covariance.map((row, k) => Math.sqrt(row[k])),
    covariance,
    residuals: r,
    rss: cost,
    s: Math.sqrt(s2),
    r2: sst > 0 ? 1 - cost / sst : 1,
    dof,
    iterations: it + 1,
    converged,
  };
}

export type DataKind = 'ev' | 'pv';

export interface EosFit extends FitResult {
  kind: EosKind;
  data: DataKind;
  /** Named parameters. E0 is absent for P–V fits. */
  E0?: number;
  V0: number;
  B0: number;
  B1: number;
}

/** Quadratic E(V) guess for E–V data: vertex gives V₀, curvature gives B₀ = V₀ E″. */
function guessEV(V: number[], E: number[]): number[] {
  let k = 0;
  for (let i = 1; i < E.length; i++) if (E[i] < E[k]) k = i;
  const i0 = Math.max(0, Math.min(V.length - 3, k - 1));
  const [x1, x2, x3] = [V[i0], V[i0 + 1], V[i0 + 2]];
  const [y1, y2, y3] = [E[i0], E[i0 + 1], E[i0 + 2]];
  const a = ((y3 - y2) / (x3 - x2) - (y2 - y1) / (x2 - x1)) / (x3 - x1);
  const b = (y2 - y1) / (x2 - x1) - a * (x1 + x2);
  const V0 = a > 0 ? -b / (2 * a) : V[k];
  const B0 = a > 0 ? 2 * a * V0 * EV_A3_TO_GPA : 100;
  return [E[k], V0, Math.max(1, B0), 4];
}

/** Fit an EOS to E–V (eV, Å³) or P–V (GPa, Å³) data. Points are sorted by volume. */
export function fitEos(kind: EosKind, data: DataKind, V: number[], Y: number[], guess?: Partial<{ V0: number; B0: number; B1: number }>): EosFit {
  const order = V.map((_, i) => i).sort((a, b) => V[a] - V[b]);
  const xs = order.map((i) => V[i]);
  const ys = order.map((i) => Y[i]);
  const valid = (q: number[]) => {
    const [V0, B0, B1] = data === 'ev' ? q.slice(1) : q;
    return V0 > 0 && B0 > 0 && B1 > 1.0001 && B1 < 30;
  };
  if (data === 'ev') {
    const p0 = guessEV(xs, ys);
    if (guess?.V0) p0[1] = guess.V0;
    if (guess?.B0) p0[2] = guess.B0;
    if (guess?.B1) p0[3] = guess.B1;
    const fit = levenbergMarquardt((p, x) => energy(kind, x, p[0], p[1], p[2], p[3]), xs, ys, p0, { valid });
    const [E0, V0, B0, B1] = fit.params;
    return { ...fit, kind, data, E0, V0, B0, B1 };
  }
  // P–V: V₀ starts at the largest volume (lowest pressure) extrapolated slightly.
  const lowP = ys.indexOf(Math.min(...ys));
  const p0 = [guess?.V0 ?? xs[lowP] * (1 + Math.max(0, ys[lowP]) / 200), guess?.B0 ?? 150, guess?.B1 ?? 4];
  const fit = levenbergMarquardt((p, x) => pressure(kind, x, p[0], p[1], p[2]), xs, ys, p0, { valid });
  const [V0, B0, B1] = fit.params;
  return { ...fit, kind, data, V0, B0, B1 };
}

/** Parse two-column numeric text (CSV, TSV or whitespace). Header lines and # comments are skipped. */
export function parseXY(text: string, maxRows = 5000): { x: number[]; y: number[]; skipped: number } {
  const x: number[] = [];
  const y: number[] = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const parts = t.split(/[\s,;]+/).map(Number);
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      x.push(parts[0]);
      y.push(parts[1]);
      if (x.length >= maxRows) break;
    } else skipped++;
  }
  return { x, y, skipped };
}

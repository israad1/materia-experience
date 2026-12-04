/**
 * Quantum mechanics for teaching: analytical eigenstates and a norm-conserving
 * time-dependent solver.
 *
 * Units: atomic units unless stated (ħ = mₑ = e = 4πε₀ = 1). Lengths in Bohr radii a₀
 * (0.529177 Å), energies in hartree Eₕ (27.2114 eV), time in ħ/Eₕ (24.19 as).
 */

export const HARTREE_EV = 27.211386245988;
export const BOHR_A = 0.529177210903;

// ---------------------------------------------------------------------------
// Special functions
// ---------------------------------------------------------------------------

export function factorial(n: number): number {
  let f = 1;
  for (let k = 2; k <= n; k++) f *= k;
  return f;
}

/** Generalised Laguerre polynomial L_k^α(x) by three-term recurrence. */
export function laguerre(k: number, alpha: number, x: number): number {
  if (k === 0) return 1;
  let l0 = 1;
  let l1 = 1 + alpha - x;
  for (let j = 1; j < k; j++) {
    const l2 = ((2 * j + 1 + alpha - x) * l1 - (j + alpha) * l0) / (j + 1);
    l0 = l1;
    l1 = l2;
  }
  return l1;
}

/** Associated Legendre P_l^m(x), m ≥ 0, with the Condon–Shortley phase. */
export function legendre(l: number, m: number, x: number): number {
  let pmm = 1;
  if (m > 0) {
    const s = Math.sqrt(Math.max(0, (1 - x) * (1 + x)));
    let f = 1;
    for (let i = 1; i <= m; i++) {
      pmm *= -f * s;
      f += 2;
    }
  }
  if (l === m) return pmm;
  let pm1 = x * (2 * m + 1) * pmm;
  if (l === m + 1) return pm1;
  let pll = 0;
  for (let ll = m + 2; ll <= l; ll++) {
    pll = ((2 * ll - 1) * x * pm1 - (ll + m - 1) * pmm) / (ll - m);
    pmm = pm1;
    pm1 = pll;
  }
  return pll;
}

/** Real spherical harmonic Y_lm(θ, φ): cos(mφ) for m > 0, sin(|m|φ) for m < 0. Orthonormal on the sphere. */
export function realY(l: number, m: number, theta: number, phi: number): number {
  const am = Math.abs(m);
  const N = Math.sqrt(((2 * l + 1) / (4 * Math.PI)) * (factorial(l - am) / factorial(l + am)));
  const P = legendre(l, am, Math.cos(theta));
  if (m === 0) return N * P;
  return Math.SQRT2 * N * P * (m > 0 ? Math.cos(am * phi) : Math.sin(am * phi));
}

// ---------------------------------------------------------------------------
// Hydrogen-like atom (non-relativistic, infinite nuclear mass)
// ---------------------------------------------------------------------------

/** Radial function R_nl(r) for nuclear charge Z, r in a₀. ∫ R² r² dr = 1. */
export function radialR(n: number, l: number, r: number, Z = 1): number {
  const rho = (2 * Z * r) / n;
  const norm = Math.sqrt((2 * Z / n) ** 3 * (factorial(n - l - 1) / (2 * n * factorial(n + l))));
  return norm * Math.exp(-rho / 2) * rho ** l * laguerre(n - l - 1, 2 * l + 1, rho);
}

/** Real hydrogenic orbital ψ_nlm(x, y, z), coordinates in a₀. */
export function orbital(n: number, l: number, m: number, x: number, y: number, z: number, Z = 1): number {
  const r = Math.hypot(x, y, z);
  if (r === 0) return l === 0 ? radialR(n, 0, 0, Z) * realY(0, 0, 0, 0) : 0;
  return radialR(n, l, r, Z) * realY(l, m, Math.acos(z / r), Math.atan2(y, x));
}

/** Energy in hartree: E_n = −Z²/(2n²). */
export const hydrogenEnergy = (n: number, Z = 1) => -(Z * Z) / (2 * n * n);

/** ⟨r⟩ for state nl, in a₀. */
export const meanRadius = (n: number, l: number, Z = 1) => (3 * n * n - l * (l + 1)) / (2 * Z);

export function validQuantumNumbers(n: number, l: number, m: number): boolean {
  return Number.isInteger(n) && Number.isInteger(l) && Number.isInteger(m) && n >= 1 && l >= 0 && l < n && Math.abs(m) <= l;
}

const SUB = ['s', 'p', 'd', 'f', 'g', 'h'];
/** Conventional real-orbital label, e.g. 3d_{xy}. */
export function orbitalLabel(n: number, l: number, m: number): string {
  const names: Record<string, string> = {
    '1,1': 'x', '1,-1': 'y', '1,0': 'z',
    '2,-2': 'xy', '2,-1': 'yz', '2,0': 'z²', '2,1': 'xz', '2,2': 'x²−y²',
  };
  const tail = names[`${l},${m}`] ?? (l > 0 ? `m=${m}` : '');
  return `${n}${SUB[l] ?? `l=${l}`}${tail ? ` ${tail}` : ''}`;
}

// ---------------------------------------------------------------------------
// Particle in a box and harmonic oscillator
// ---------------------------------------------------------------------------

/** Infinite square well on [0, L]: ψ_n = √(2/L) sin(nπx/L), E_n = n²π²/(2L²) (a.u., m = 1). */
export const boxPsi = (n: number, x: number, L: number) => (x <= 0 || x >= L ? 0 : Math.sqrt(2 / L) * Math.sin((n * Math.PI * x) / L));
export const boxEnergy = (n: number, L: number, mass = 1) => (n * n * Math.PI * Math.PI) / (2 * mass * L * L);

/** Normalised harmonic-oscillator eigenfunctions ψ_0…ψ_nmax at x (ħ = m = ω = 1), by stable recurrence. */
export function hoPsiAll(nmax: number, x: number): number[] {
  const out = new Array<number>(nmax + 1);
  out[0] = Math.PI ** -0.25 * Math.exp(-(x * x) / 2);
  if (nmax >= 1) out[1] = Math.SQRT2 * x * out[0];
  for (let n = 1; n < nmax; n++) out[n + 1] = Math.sqrt(2 / (n + 1)) * x * out[n] - Math.sqrt(n / (n + 1)) * out[n - 1];
  return out;
}
export const hoEnergy = (n: number) => n + 0.5;

/** Analytic superposition Ψ(x, t) = Σ c_n ψ_n(x) e^{−iE_n t}. Returns [Re, Im]. */
export function superpose(coeffs: number[], psi: (n: number) => number, E: (n: number) => number, t: number): [number, number] {
  let norm = 0;
  for (const c of coeffs) norm += c * c;
  const s = norm > 0 ? 1 / Math.sqrt(norm) : 0;
  let re = 0, im = 0;
  coeffs.forEach((c, i) => {
    if (!c) return;
    const p = psi(i) * c * s;
    const ph = -E(i) * t;
    re += p * Math.cos(ph);
    im += p * Math.sin(ph);
  });
  return [re, im];
}

// ---------------------------------------------------------------------------
// 1D time-dependent Schrödinger equation: Crank–Nicolson
// ---------------------------------------------------------------------------

export type PotentialKind = 'free' | 'barrier' | 'step' | 'well' | 'harmonic' | 'double';

export interface PotentialSpec {
  kind: PotentialKind;
  /** Height (barrier, step) or depth (well), hartree. */
  V0: number;
  /** Width, a₀. */
  width: number;
}

export function potential(spec: PotentialSpec, x: number): number {
  const { kind, V0, width: a } = spec;
  switch (kind) {
    case 'free':
      return 0;
    case 'barrier':
      return x >= 0 && x <= a ? V0 : 0;
    case 'step':
      return x >= 0 ? V0 : 0;
    case 'well':
      return x >= 0 && x <= a ? -V0 : 0;
    case 'harmonic':
      return 0.5 * (V0 / 100) * x * x;
    case 'double': {
      const gap = 3 * a;
      return (x >= 0 && x <= a) || (x >= a + gap && x <= 2 * a + gap) ? V0 : 0;
    }
  }
}

/**
 * Unitary Crank–Nicolson propagation of ψ on a uniform grid with ψ = 0 at both ends:
 *   (1 + iHΔt/2) ψⁿ⁺¹ = (1 − iHΔt/2) ψⁿ,  H = −½ ∂²ₓ + V(x)   (m = ħ = 1).
 * Second order in Δt and Δx, unconditionally stable, conserves the discrete norm exactly.
 */
export class Wave1D {
  readonly x: Float64Array;
  readonly V: Float64Array;
  re: Float64Array;
  im: Float64Array;
  t = 0;
  // Pre-factored tridiagonal system (Thomas algorithm), complex.
  private cr: Float64Array;
  private ci: Float64Array;
  private dr: Float64Array;
  private di: Float64Array;
  constructor(
    readonly n: number,
    readonly xmin: number,
    readonly xmax: number,
    readonly dt: number,
    V: (x: number) => number,
  ) {
    this.x = new Float64Array(n);
    this.V = new Float64Array(n);
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
    this.cr = new Float64Array(n);
    this.ci = new Float64Array(n);
    this.dr = new Float64Array(n);
    this.di = new Float64Array(n);
    const dx = (xmax - xmin) / (n - 1);
    for (let i = 0; i < n; i++) {
      this.x[i] = xmin + i * dx;
      this.V[i] = V(this.x[i]);
    }
    this.factor();
  }

  get dx(): number {
    return (this.xmax - this.xmin) / (this.n - 1);
  }

  /** LHS: diagonal a_i = 1 + iΔt/2 (1/Δx² + V_i), off-diagonal b = −iΔt/(4Δx²). */
  private factor(): void {
    const { n, dt, V } = this;
    const dx2 = this.dx * this.dx;
    const bi = -dt / (4 * dx2); // b = i·bi
    // Forward elimination of the constant matrix: store modified super-diagonal c'_i and 1/denominators.
    // Interior points only: ψ₀ = ψ_{n−1} = 0 exactly (Dirichlet).
    let pr = 0, pi = 0; // c'_{i-1}
    for (let i = 1; i < n - 1; i++) {
      const ai = (dt / 2) * (1 / dx2 + V[i]);
      // denom = a_i − b·c'_{i−1}, with a_i = 1 + i·ai, b = i·bi
      // b·c' = i·bi·(pr + i·pi) = −bi·pi + i·bi·pr
      const denR = 1 - -bi * pi;
      const denI = ai - bi * pr;
      const m = denR * denR + denI * denI;
      // store 1/denom
      this.dr[i] = denR / m;
      this.di[i] = -denI / m;
      // c'_i = b / denom = i·bi·(1/denom)
      const cr = -bi * this.di[i];
      const ci = bi * this.dr[i];
      this.cr[i] = cr;
      this.ci[i] = ci;
      pr = cr;
      pi = ci;
    }
  }

  /** Gaussian wave packet exp(−(x−x₀)²/(4σ²)) e^{ik₀x}, normalised. σ is the position spread. */
  setGaussian(x0: number, sigma: number, k0: number): void {
    for (let i = 0; i < this.n; i++) {
      const d = this.x[i] - x0;
      const a = Math.exp(-(d * d) / (4 * sigma * sigma));
      this.re[i] = a * Math.cos(k0 * this.x[i]);
      this.im[i] = a * Math.sin(k0 * this.x[i]);
    }
    this.re[0] = this.im[0] = this.re[this.n - 1] = this.im[this.n - 1] = 0;
    this.normalise();
    this.t = 0;
  }

  normalise(): void {
    const s = 1 / Math.sqrt(this.norm());
    for (let i = 0; i < this.n; i++) {
      this.re[i] *= s;
      this.im[i] *= s;
    }
  }

  norm(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.re[i] ** 2 + this.im[i] ** 2;
    return s * this.dx;
  }

  step(): void {
    const { n, dt, V, re, im } = this;
    const dx2 = this.dx * this.dx;
    const bi = -dt / (4 * dx2);
    // RHS r = (1 − iHΔt/2) ψ:  diag 1 − i·ai, off-diag −b = −i·bi
    const rr = new Float64Array(n);
    const ri = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) {
      const ai = (dt / 2) * (1 / dx2 + V[i]);
      const sr = re[i - 1] + re[i + 1];
      const si = im[i - 1] + im[i + 1];
      // (1 − i ai) ψ_i − i bi (ψ_{i−1} + ψ_{i+1})
      rr[i] = re[i] + ai * im[i] + bi * si;
      ri[i] = im[i] - ai * re[i] - bi * sr;
    }
    // Forward sweep: d'_i = (r_i − b d'_{i−1}) / denom_i
    let pr = 0, pi = 0;
    for (let i = 1; i < n - 1; i++) {
      // b·d'_{i−1} = i·bi·(pr + i·pi) = −bi·pi + i·bi·pr
      const xr = rr[i] + bi * pi;
      const xi = ri[i] - bi * pr;
      const nr = xr * this.dr[i] - xi * this.di[i];
      const ni = xr * this.di[i] + xi * this.dr[i];
      rr[i] = nr;
      ri[i] = ni;
      pr = nr;
      pi = ni;
    }
    // Back substitution: ψ_i = d'_i − c'_i ψ_{i+1}
    re[0] = im[0] = re[n - 1] = im[n - 1] = 0;
    re[n - 2] = rr[n - 2];
    im[n - 2] = ri[n - 2];
    for (let i = n - 3; i >= 1; i--) {
      const cr = this.cr[i], ci = this.ci[i];
      re[i] = rr[i] - (cr * re[i + 1] - ci * im[i + 1]);
      im[i] = ri[i] - (cr * im[i + 1] + ci * re[i + 1]);
    }
    this.t += dt;
  }

  /** Probability in x > a. */
  probabilityBeyond(a: number): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) if (this.x[i] > a) s += this.re[i] ** 2 + this.im[i] ** 2;
    return s * this.dx;
  }

  expectationX(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.x[i] * (this.re[i] ** 2 + this.im[i] ** 2);
    return (s * this.dx) / this.norm();
  }

  spreadX(): number {
    const m = this.expectationX();
    let s = 0;
    for (let i = 0; i < this.n; i++) s += (this.x[i] - m) ** 2 * (this.re[i] ** 2 + this.im[i] ** 2);
    return Math.sqrt((s * this.dx) / this.norm());
  }

  /** ⟨H⟩ with the same finite-difference Hamiltonian. */
  energy(): number {
    const { n, re, im, V } = this;
    const dx2 = this.dx * this.dx;
    let e = 0;
    for (let i = 1; i < n - 1; i++) {
      const lapR = (re[i - 1] - 2 * re[i] + re[i + 1]) / dx2;
      const lapI = (im[i - 1] - 2 * im[i] + im[i + 1]) / dx2;
      e += re[i] * (-0.5 * lapR + V[i] * re[i]) + im[i] * (-0.5 * lapI + V[i] * im[i]);
    }
    return (e * this.dx) / this.norm();
  }
}

/** Free Gaussian packet width: σ(t) = σ₀ √(1 + (t/(2σ₀²))²)  (ħ = m = 1). */
export const freeSpread = (sigma0: number, t: number) => sigma0 * Math.sqrt(1 + (t / (2 * sigma0 * sigma0)) ** 2);

/** Plane-wave transmission through a rectangular barrier of height V0 and width a (ħ = m = 1). */
export function barrierTransmission(E: number, V0: number, a: number): number {
  if (E <= 0) return 0;
  if (V0 === 0 || a === 0) return 1;
  if (Math.abs(E - V0) < 1e-12) return 1 / (1 + (a * a * V0) / 2);
  if (E < V0) {
    const k = Math.sqrt(2 * (V0 - E));
    const s = Math.sinh(k * a);
    return 1 / (1 + (V0 * V0 * s * s) / (4 * E * (V0 - E)));
  }
  const k = Math.sqrt(2 * (E - V0));
  const s = Math.sin(k * a);
  return 1 / (1 + (V0 * V0 * s * s) / (4 * E * (E - V0)));
}

/** Transmission averaged over a Gaussian packet's momentum distribution (σ_k = 1/(2σ)). */
export function packetTransmission(k0: number, sigma: number, V0: number, a: number): number {
  const sk = 1 / (2 * sigma);
  let num = 0, den = 0;
  for (let i = -400; i <= 400; i++) {
    const k = k0 + (i / 100) * sk;
    const w = Math.exp(-((k - k0) ** 2) / (2 * sk * sk));
    den += w;
    if (k > 0) num += w * barrierTransmission((k * k) / 2, V0, a);
  }
  return num / den;
}

// ---------------------------------------------------------------------------
// Double slit (Fraunhofer, scalar wave optics / matter waves)
// ---------------------------------------------------------------------------

/** Far-field intensity for two slits of width w, centre spacing d, wavelength λ, angle θ. Normalised to 1 at θ = 0. */
export function doubleSlit(theta: number, lambda: number, d: number, w: number, slits: 1 | 2 = 2): number {
  const s = Math.sin(theta);
  const beta = (Math.PI * w * s) / lambda;
  const sinc = beta === 0 ? 1 : Math.sin(beta) / beta;
  const env = sinc * sinc;
  if (slits === 1) return env;
  const alpha = (Math.PI * d * s) / lambda;
  return env * Math.cos(alpha) ** 2;
}

/** de Broglie wavelength λ = h/(mv) in metres. */
export const deBroglie = (massKg: number, speed: number) => 6.62607015e-34 / (massKg * speed);

// ---------------------------------------------------------------------------
// Tight-binding bands
// ---------------------------------------------------------------------------

/** 1D monatomic chain: E(k) = ε − 2t cos(ka). */
export const chainBand = (k: number, eps: number, t: number, a = 1) => eps - 2 * t * Math.cos(k * a);

/** 1D chain with two sites per cell (on-site εA, εB; alternating hoppings t1, t2). Returns [lower, upper]. */
export function diatomicBands(k: number, epsA: number, epsB: number, t1: number, t2: number, a = 1): [number, number] {
  // H(k) = [[εA, t1 + t2 e^{−ika}], [c.c., εB]]
  const ox = t1 + t2 * Math.cos(k * a);
  const oy = -t2 * Math.sin(k * a);
  const off = Math.hypot(ox, oy);
  const mean = (epsA + epsB) / 2;
  const half = (epsA - epsB) / 2;
  const r = Math.sqrt(half * half + off * off);
  return [mean - r, mean + r];
}

/** Graphene π bands, nearest-neighbour hopping t (eV), lattice constant a (C–C distance × √3). */
export function grapheneBands(kx: number, ky: number, t: number, a = 1): [number, number] {
  // a1 = a(1, 0), a2 = a(1/2, √3/2)
  const p1 = kx * a, p2 = (kx * a) / 2 + (ky * a * Math.sqrt(3)) / 2;
  const re = 1 + Math.cos(p1) + Math.cos(p2);
  const im = Math.sin(p1) + Math.sin(p2);
  const f = Math.hypot(re, im);
  return [-t * f, t * f];
}

/** High-symmetry path Γ → K → M → Γ for the hexagonal lattice above. */
export function hexPath(a: number, n: number): { k: [number, number][]; s: number[]; ticks: [number, string][] } {
  const G: [number, number] = [0, 0];
  const K: [number, number] = [(4 * Math.PI) / (3 * a), 0];
  const M: [number, number] = [Math.PI / a, Math.PI / (Math.sqrt(3) * a)];
  const legs: [[number, number], [number, number], string][] = [
    [G, K, 'Γ'],
    [K, M, 'K'],
    [M, G, 'M'],
  ];
  const k: [number, number][] = [];
  const s: number[] = [];
  const ticks: [number, string][] = [];
  let acc = 0;
  for (const [p, q, label] of legs) {
    ticks.push([acc, label]);
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let i = 0; i < n; i++) {
      const f = i / n;
      k.push([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]);
      s.push(acc + f * len);
    }
    acc += len;
  }
  k.push(G);
  s.push(acc);
  ticks.push([acc, 'Γ']);
  return { k, s, ticks };
}

// ---------------------------------------------------------------------------
// Spin ½ and the Bloch sphere
// ---------------------------------------------------------------------------

export interface C {
  re: number;
  im: number;
}
export type Spinor = [C, C];
export type Gate = [[C, C], [C, C]];

const c = (re: number, im = 0): C => ({ re, im });
const mul = (a: C, b: C): C => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const add = (a: C, b: C): C => c(a.re + b.re, a.im + b.im);
const conj = (a: C): C => c(a.re, -a.im);
const abs2 = (a: C) => a.re * a.re + a.im * a.im;

/** |ψ⟩ = cos(θ/2)|0⟩ + e^{iφ} sin(θ/2)|1⟩. */
export const spinor = (theta: number, phi: number): Spinor => [c(Math.cos(theta / 2)), c(Math.sin(theta / 2) * Math.cos(phi), Math.sin(theta / 2) * Math.sin(phi))];

/** Bloch vector (⟨σx⟩, ⟨σy⟩, ⟨σz⟩). */
export function blochVector([a, b]: Spinor): [number, number, number] {
  const ab = mul(conj(a), b);
  return [2 * ab.re, 2 * ab.im, abs2(a) - abs2(b)];
}

export const apply = (g: Gate, [a, b]: Spinor): Spinor => [add(mul(g[0][0], a), mul(g[0][1], b)), add(mul(g[1][0], a), mul(g[1][1], b))];

const r2 = Math.SQRT1_2;
export const GATES: Record<'X' | 'Y' | 'Z' | 'H' | 'S' | 'T', Gate> = {
  X: [[c(0), c(1)], [c(1), c(0)]],
  Y: [[c(0), c(0, -1)], [c(0, 1), c(0)]],
  Z: [[c(1), c(0)], [c(0), c(-1)]],
  H: [[c(r2), c(r2)], [c(r2), c(-r2)]],
  S: [[c(1), c(0)], [c(0), c(0, 1)]],
  T: [[c(1), c(0)], [c(0), c(r2, r2)]],
};

/** Precession U = exp(−i (ω t/2) n̂·σ) about unit axis n̂ (spin in a magnetic field along n̂). */
export function precession(n: [number, number, number], omegaT: number): Gate {
  const len = Math.hypot(...n) || 1;
  const [x, y, z] = n.map((v) => v / len);
  const ch = Math.cos(omegaT / 2), sh = Math.sin(omegaT / 2);
  // cos I − i sin (n·σ)
  return [
    [c(ch, -sh * z), c(-sh * y, -sh * x)],
    [c(sh * y, -sh * x), c(ch, sh * z)],
  ];
}

/** Probability of measuring spin up along unit axis n̂: (1 + r·n̂)/2. */
export function probUp(s: Spinor, n: [number, number, number]): number {
  const r = blochVector(s);
  const len = Math.hypot(...n) || 1;
  return (1 + (r[0] * n[0] + r[1] * n[1] + r[2] * n[2]) / len) / 2;
}

// ---------------------------------------------------------------------------
// Symmetric eigenproblem (Jacobi rotations): numerical check of tight-binding rings
// ---------------------------------------------------------------------------

export function jacobiEigenvalues(A: number[][], tol = 1e-12, maxSweeps = 100): number[] {
  const n = A.length;
  const a = A.map((r) => [...r]);
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] ** 2;
    if (off < tol * tol) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const cs = 1 / Math.sqrt(t * t + 1), sn = t * cs;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = cs * akp - sn * akq;
          a[k][q] = sn * akp + cs * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = cs * apk - sn * aqk;
          a[q][k] = sn * apk + cs * aqk;
        }
      }
  }
  return a.map((r, i) => r[i]).sort((x, y) => x - y);
}

/** Hamiltonian of an N-site ring with on-site ε and hopping −t. */
export function ringHamiltonian(N: number, eps: number, t: number): number[][] {
  const H = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  for (let i = 0; i < N; i++) {
    H[i][i] = eps;
    H[i][(i + 1) % N] += -t;
    H[(i + 1) % N][i] += -t;
  }
  return H;
}

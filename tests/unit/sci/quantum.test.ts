import { describe, expect, it } from 'vitest';
import {
  GATES, Wave1D, apply, barrierTransmission, blochVector, boxEnergy, boxPsi, chainBand, diatomicBands, doubleSlit, freeSpread,
  grapheneBands, hexPath, hoPsiAll, jacobiEigenvalues, laguerre, legendre, meanRadius, orbital, packetTransmission, precession,
  probUp, radialR, realY, ringHamiltonian, spinor, superpose, hoEnergy,
} from '../../../src/sci/quantum';

const integrate = (f: (x: number) => number, a: number, b: number, n = 20000) => {
  const h = (b - a) / n;
  let s = 0.5 * (f(a) + f(b));
  for (let i = 1; i < n; i++) s += f(a + i * h);
  return s * h;
};

describe('special functions', () => {
  it('Laguerre and Legendre match closed forms', () => {
    expect(laguerre(2, 1, 0.7)).toBeCloseTo(0.5 * (0.49 - 6 * 0.7 + 6), 12); // L_2^1 = (x² − 6x + 6)/2
    expect(legendre(2, 0, 0.3)).toBeCloseTo(0.5 * (3 * 0.09 - 1), 12);
    expect(legendre(1, 1, 0.6)).toBeCloseTo(-Math.sqrt(1 - 0.36), 12);
  });
  it('real spherical harmonics are orthonormal', () => {
    const pairs: [number, number, number, number][] = [[1, 0, 1, 0], [2, -2, 2, -2], [3, 1, 3, 1], [2, 1, 2, -1], [1, 1, 2, 1]];
    for (const [l1, m1, l2, m2] of pairs) {
      let s = 0;
      const nt = 200, np = 200;
      for (let i = 0; i < nt; i++)
        for (let j = 0; j < np; j++) {
          const th = ((i + 0.5) * Math.PI) / nt, ph = ((j + 0.5) * 2 * Math.PI) / np;
          s += realY(l1, m1, th, ph) * realY(l2, m2, th, ph) * Math.sin(th) * (Math.PI / nt) * ((2 * Math.PI) / np);
        }
      expect(s).toBeCloseTo(l1 === l2 && m1 === m2 ? 1 : 0, 3);
    }
  });
});

describe('hydrogen atom', () => {
  it('radial functions are normalised and give ⟨r⟩ = (3n² − l(l+1))/2', () => {
    for (const [n, l] of [[1, 0], [2, 0], [2, 1], [3, 2], [4, 1], [5, 3]]) {
      expect(integrate((r) => (radialR(n, l, r) * r) ** 2, 0, 120)).toBeCloseTo(1, 6);
      expect(integrate((r) => r * (radialR(n, l, r) * r) ** 2, 0, 160)).toBeCloseTo(meanRadius(n, l), 4);
    }
  });
  it('matches closed forms R₁₀ = 2e^{−r} and R₂₁ = r e^{−r/2}/(2√6)', () => {
    expect(radialR(1, 0, 0.8)).toBeCloseTo(2 * Math.exp(-0.8), 12);
    expect(radialR(2, 1, 1.3)).toBeCloseTo((1.3 * Math.exp(-0.65)) / (2 * Math.sqrt(6)), 12);
  });
  it('has n − l − 1 radial nodes', () => {
    for (const [n, l] of [[3, 0], [4, 1], [5, 2]]) {
      let nodes = 0;
      let prev = radialR(n, l, 0.01);
      for (let r = 0.02; r < 80; r += 0.01) {
        const v = radialR(n, l, r);
        if (v * prev < 0) nodes++;
        prev = v;
      }
      expect(nodes).toBe(n - l - 1);
    }
  });
  it('orbital values combine radial and angular parts (2p_z on the z axis)', () => {
    expect(orbital(2, 1, 0, 0, 0, 2)).toBeCloseTo(radialR(2, 1, 2) * Math.sqrt(3 / (4 * Math.PI)), 12);
    expect(orbital(2, 1, 0, 2, 0, 0)).toBeCloseTo(0, 12);
  });
});

describe('box and oscillator', () => {
  it('box states are orthonormal with E_n = n²π²/2L²', () => {
    const L = 3;
    expect(integrate((x) => boxPsi(2, x, L) ** 2, 0, L)).toBeCloseTo(1, 8);
    expect(integrate((x) => boxPsi(1, x, L) * boxPsi(3, x, L), 0, L)).toBeCloseTo(0, 8);
    expect(boxEnergy(2, L)).toBeCloseTo((4 * Math.PI ** 2) / 18, 12);
  });
  it('oscillator states are orthonormal and satisfy Hψ = (n + ½)ψ', () => {
    for (const n of [0, 1, 4, 10]) {
      expect(integrate((x) => hoPsiAll(n, x)[n] ** 2, -12, 12)).toBeCloseTo(1, 8);
      const h = 1e-3, x = 0.37;
      const psi = (y: number) => hoPsiAll(n, y)[n];
      const Hpsi = -0.5 * (psi(x + h) - 2 * psi(x) + psi(x - h)) / (h * h) + 0.5 * x * x * psi(x);
      expect(Hpsi).toBeCloseTo(hoEnergy(n) * psi(x), 4);
    }
    expect(integrate((x) => hoPsiAll(3, x)[1] * hoPsiAll(3, x)[3], -12, 12)).toBeCloseTo(0, 8);
  });
  it('superposition of two box states oscillates with the beat period 2π/(E₂ − E₁)', () => {
    const L = 1;
    const T = (2 * Math.PI) / (boxEnergy(2, L) - boxEnergy(1, L));
    const meanX = (t: number) => integrate((x) => { const [re, im] = superpose([0, 1, 1], (n) => boxPsi(n, x, L), (n) => boxEnergy(n, L), t); return x * (re * re + im * im); }, 0, L, 4000);
    expect(meanX(0)).not.toBeCloseTo(0.5, 2);
    expect(meanX(T)).toBeCloseTo(meanX(0), 6);
    expect(meanX(T / 2)).toBeCloseTo(1 - meanX(0), 6);
  });
});

describe('Crank–Nicolson wave packets', () => {
  it('conserves the norm and energy, and a free packet spreads as σ₀√(1 + (t/2σ₀²)²)', () => {
    const w = new Wave1D(3000, -150, 150, 0.02, () => 0);
    w.setGaussian(-40, 2, 1);
    const e0 = w.energy();
    for (let k = 0; k < 2000; k++) w.step();
    expect(w.norm()).toBeCloseTo(1, 10);
    expect(w.energy()).toBeCloseTo(e0, 6);
    // Finite differences give group velocity sin(kΔx)/Δx rather than k: a documented numerical dispersion.
    const vDiscrete = Math.sin(1 * w.dx) / w.dx;
    expect(Math.abs(w.expectationX() - (-40 + vDiscrete * w.t))).toBeLessThan(0.03);
    expect(Math.abs(w.expectationX() - (-40 + w.t))).toBeLessThan(0.1);
    expect(Math.abs(w.spreadX() / freeSpread(2, w.t) - 1)).toBeLessThan(0.01); // within 1%
  });
  it('barrier transmission matches the analytic plane-wave result averaged over the packet', () => {
    for (const [k0, V0] of [[1.2, 1.0], [1.6, 1.0], [1.0, 0.4]]) {
      const a = 1.5;
      const w = new Wave1D(8000, -250, 250, 0.02, (x) => (x >= 0 && x <= a ? V0 : 0));
      w.setGaussian(-80, 12, k0);
      const steps = Math.round(160 / k0 / 0.02);
      for (let k = 0; k < steps; k++) w.step();
      expect(Math.abs(w.probabilityBeyond(a) - packetTransmission(k0, 12, V0, a))).toBeLessThan(0.01);
    }
  }, 30000);
  it('analytic transmission: continuous at E = V₀, resonant (T = 1) at k′a = nπ, tunnels below the barrier', () => {
    expect(barrierTransmission(1 - 1e-6, 1, 2)).toBeCloseTo(barrierTransmission(1, 1, 2), 4);
    expect(barrierTransmission(1 + 1e-6, 1, 2)).toBeCloseTo(barrierTransmission(1, 1, 2), 4);
    const a = 2, V0 = 1, E = V0 + (Math.PI / a) ** 2 / 2;
    expect(barrierTransmission(E, V0, a)).toBeCloseTo(1, 10);
    expect(barrierTransmission(0.5, 1, 1)).toBeGreaterThan(0);
    expect(barrierTransmission(0.5, 1, 1)).toBeLessThan(1);
  });
});

describe('double slit', () => {
  it('has a central maximum, zeros where the two paths differ by λ/2, and a single-slit envelope', () => {
    const lambda = 1, d = 5, w = 1;
    expect(doubleSlit(0, lambda, d, w)).toBeCloseTo(1, 12);
    expect(doubleSlit(Math.asin(lambda / (2 * d)), lambda, d, w)).toBeCloseTo(0, 12);
    expect(doubleSlit(Math.asin(lambda / w), lambda, d, w, 1)).toBeCloseTo(0, 12);
  });
});

describe('tight-binding bands', () => {
  it('a ring diagonalised numerically lies exactly on the band E(k) = ε − 2t cos k', () => {
    const N = 12;
    const ev = jacobiEigenvalues(ringHamiltonian(N, 0.5, 1));
    const analytic = Array.from({ length: N }, (_, j) => chainBand((2 * Math.PI * j) / N, 0.5, 1)).sort((a, b) => a - b);
    ev.forEach((e, i) => expect(e).toBeCloseTo(analytic[i], 9));
  });
  it('the diatomic chain opens a gap 2|t1 − t2| (or |εA − εB|) at the zone boundary', () => {
    const [lo, hi] = diatomicBands(Math.PI, 0, 0, 1, 0.6);
    expect(hi - lo).toBeCloseTo(0.8, 12);
    const [l2, h2] = diatomicBands(Math.PI, 0.5, -0.5, 1, 1);
    expect(h2 - l2).toBeCloseTo(1, 12);
  });
  it('graphene bands touch at K (Dirac point) and span ±3t at Γ', () => {
    const p = hexPath(1, 50);
    const K = p.k[50];
    const [l, u] = grapheneBands(K[0], K[1], 2.7);
    expect(u - l).toBeCloseTo(0, 9);
    expect(grapheneBands(0, 0, 2.7)[1]).toBeCloseTo(8.1, 12);
  });
});

describe('spin ½', () => {
  it('basis states sit at the poles; H|0⟩ points along +x', () => {
    expect(blochVector(spinor(0, 0))).toEqual([0, 0, 1]);
    const v = blochVector(apply(GATES.H, spinor(0, 0)));
    expect(v[0]).toBeCloseTo(1, 12);
    expect(v[2]).toBeCloseTo(0, 12);
  });
  it('gates are unitary and precession rotates the Bloch vector about the field', () => {
    for (const g of Object.values(GATES)) {
      const s = apply(g, spinor(1.1, 0.4));
      expect(Math.hypot(...blochVector(s))).toBeCloseTo(1, 12);
    }
    // Start along +x, field along +z, ωt = π/2: ends along +y.
    const s = apply(precession([0, 0, 1], Math.PI / 2), spinor(Math.PI / 2, 0));
    const v = blochVector(s);
    expect(v[0]).toBeCloseTo(0, 12);
    expect(v[1]).toBeCloseTo(1, 12);
  });
  it('measurement probability is cos²(θ/2) along z', () => {
    expect(probUp(spinor(1, 0), [0, 0, 1])).toBeCloseTo(Math.cos(0.5) ** 2, 12);
  });
});

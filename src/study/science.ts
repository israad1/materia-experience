/**
 * Real, citable physics for Study mode. Every function here is pure and unit-tested
 * against reference values (tests/unit/science.test.ts). Nothing in this file is
 * artistic licence: if a number appears in Study mode, it came from here.
 *
 * Sources
 * - Water: IAPWS R14-08(2011) melting and sublimation curves for ice Ih;
 *   IAPWS SR1-86(1992) / Wagner & Pruss (1993) saturation vapour pressure.
 * - Carbon dioxide: Span & Wagner, J. Phys. Chem. Ref. Data 25, 1509 (1996),
 *   ancillary equations for melting, sublimation and vapour pressure.
 * - Lattice constants: room-temperature values from standard crystallographic tables.
 * - Water heat capacities and latent heats: typical textbook values near 1 atm.
 */

export type Phase = 'solid' | 'liquid' | 'gas' | 'supercritical';
export type Boundary = 'sublimation' | 'melting' | 'vaporization';

export interface Point {
  /** Temperature in kelvin. */
  T: number;
  /** Pressure in pascals. */
  p: number;
}

export interface Substance {
  id: 'water' | 'co2';
  name: string;
  formula: string;
  triple: Point;
  critical: Point;
  /** Plot window: temperature in K, pressure in Pa (log scale). */
  range: { T: [number, number]; p: [number, number] };
  /** Temperatures over which each boundary is defined (K). */
  domain: Record<Boundary, [number, number]>;
  /** Pressure in Pa on a boundary at temperature T (K). */
  curve: Record<Boundary, (T: number) => number>;
  /** True when the solid melts under pressure at lower temperature (water's anomaly). */
  meltsUnderPressure: boolean;
}

const WATER_TRIPLE: Point = { T: 273.16, p: 611.657 };
const WATER_CRITICAL: Point = { T: 647.096, p: 22.064e6 };
const CO2_TRIPLE: Point = { T: 216.592, p: 0.51795e6 };
const CO2_CRITICAL: Point = { T: 304.1282, p: 7.3773e6 };

export const SUBSTANCES: Record<Substance['id'], Substance> = {
  water: {
    id: 'water',
    name: 'Water',
    formula: 'H₂O',
    triple: WATER_TRIPLE,
    critical: WATER_CRITICAL,
    range: { T: [190, 820], p: [0.1, 2e8] },
    // Ice Ih only: above ~210 MPa other ices form, which this diagram does not model.
    domain: { sublimation: [50, WATER_TRIPLE.T], melting: [251.165, WATER_TRIPLE.T], vaporization: [WATER_TRIPLE.T, WATER_CRITICAL.T] },
    meltsUnderPressure: true,
    curve: {
      sublimation: (T) => {
        const th = T / WATER_TRIPLE.T;
        const a = [-21.2144006, 27.3203819, -6.1059813];
        const b = [0.00333333333, 1.20666667, 1.70333333];
        const s = a.reduce((acc, ai, i) => acc + ai * th ** b[i], 0);
        return WATER_TRIPLE.p * Math.exp(s / th);
      },
      melting: (T) => {
        const th = T / WATER_TRIPLE.T;
        const a = [0.119539337e7, 0.808183159e5, 0.33382686e4];
        const b = [3, 25.75, 103.75];
        return WATER_TRIPLE.p * (1 + a.reduce((acc, ai, i) => acc + ai * (1 - th ** b[i]), 0));
      },
      vaporization: (T) => {
        const tau = 1 - T / WATER_CRITICAL.T;
        const a = [-7.85951783, 1.84408259, -11.7866497, 22.6807411, -15.9618719, 1.80122502];
        const e = [1, 1.5, 3, 3.5, 4, 7.5];
        const s = a.reduce((acc, ai, i) => acc + ai * tau ** e[i], 0);
        return WATER_CRITICAL.p * Math.exp((WATER_CRITICAL.T / T) * s);
      },
    },
  },
  co2: {
    id: 'co2',
    name: 'Carbon dioxide',
    formula: 'CO₂',
    triple: CO2_TRIPLE,
    critical: CO2_CRITICAL,
    range: { T: [150, 350], p: [100, 1e8] },
    domain: { sublimation: [120, CO2_TRIPLE.T], melting: [CO2_TRIPLE.T, 330], vaporization: [CO2_TRIPLE.T, CO2_CRITICAL.T] },
    meltsUnderPressure: false,
    curve: {
      sublimation: (T) => {
        const x = 1 - T / CO2_TRIPLE.T;
        const s = -14.740846 * x + 2.4327015 * x ** 1.9 - 5.3061778 * x ** 2.9;
        return CO2_TRIPLE.p * Math.exp((CO2_TRIPLE.T / T) * s);
      },
      melting: (T) => {
        const x = T / CO2_TRIPLE.T - 1;
        return CO2_TRIPLE.p * (1 + 1955.539 * x + 2055.4593 * x * x);
      },
      vaporization: (T) => {
        const tau = 1 - T / CO2_CRITICAL.T;
        const s = -7.0602087 * tau + 1.9391218 * tau ** 1.5 - 1.6463597 * tau ** 2 - 3.2995634 * tau ** 4;
        return CO2_CRITICAL.p * Math.exp((CO2_CRITICAL.T / T) * s);
      },
    },
  },
};

/** Pressure (Pa) on a phase boundary at T (K), or null outside the boundary's domain. */
export function boundaryPressure(s: Substance, b: Boundary, T: number): number | null {
  const [lo, hi] = s.domain[b];
  if (T < lo - 1e-9 || T > hi + 1e-9) return null;
  return s.curve[b](T);
}

/** The equilibrium phase at temperature T (K) and pressure p (Pa). */
export function phaseAt(s: Substance, T: number, p: number): Phase {
  const { triple: tp, critical: cp } = s;
  if (T >= cp.T && p >= cp.p) return 'supercritical';
  if (T < tp.T) {
    if (p <= s.curve.sublimation(T)) return 'gas';
    // Water: compressing ice Ih just below 0 °C melts it.
    if (s.meltsUnderPressure && T >= s.domain.melting[0] && p > s.curve.melting(T)) return 'liquid';
    return 'solid';
  }
  if (!s.meltsUnderPressure && p > s.curve.melting(T)) return 'solid';
  if (T >= cp.T) return 'gas';
  return p > s.curve.vaporization(T) ? 'liquid' : 'gas';
}

/** Sample a boundary for plotting. */
export function sampleBoundary(s: Substance, b: Boundary, n = 80): Point[] {
  const [lo, hi] = s.domain[b];
  const t0 = Math.max(lo, s.range.T[0]);
  const t1 = Math.min(hi, s.range.T[1]);
  const out: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const T = t0 + ((t1 - t0) * i) / n;
    const p = s.curve[b](T);
    if (p >= s.range.p[0] * 0.5 && p <= s.range.p[1] * 2) out.push({ T, p });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Crystal unit cells
// ---------------------------------------------------------------------------

export type CellId = 'sc' | 'bcc' | 'fcc';

export interface UnitCell {
  id: CellId;
  name: string;
  /** Atoms per cell. */
  atoms: number;
  /** Nearest neighbours per atom. */
  coordination: number;
  /** Lattice constant a in units of the atomic radius r. */
  aOverR: number;
  /** Fraction of the cell's volume filled by atoms. */
  packing: number;
  /** Atom centres in fractional coordinates (corners, body, faces). */
  sites: [number, number, number][];
}

const corners: [number, number, number][] = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1],
];
const cell = (id: CellId, name: string, atoms: number, coordination: number, aOverR: number, extra: [number, number, number][]): UnitCell => ({
  id,
  name,
  atoms,
  coordination,
  aOverR,
  packing: (atoms * (4 / 3) * Math.PI) / aOverR ** 3,
  sites: [...corners, ...extra],
});

export const UNIT_CELLS: Record<CellId, UnitCell> = {
  sc: cell('sc', 'Simple cubic', 1, 6, 2, []),
  bcc: cell('bcc', 'Body-centred cubic', 2, 8, 4 / Math.sqrt(3), [[0.5, 0.5, 0.5]]),
  fcc: cell('fcc', 'Face-centred cubic', 4, 12, 2 * Math.SQRT2, [
    [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5], [0.5, 0.5, 1], [0.5, 1, 0.5], [1, 0.5, 0.5],
  ]),
};

export interface Metal {
  id: string;
  name: string;
  cell: CellId;
  /** Lattice constant in ångström. */
  a: number;
  /** Molar mass in g/mol. */
  molarMass: number;
}

export const METALS: Metal[] = [
  { id: 'polonium', name: 'Polonium (α)', cell: 'sc', a: 3.359, molarMass: 208.98 },
  { id: 'iron', name: 'Iron (α)', cell: 'bcc', a: 2.8665, molarMass: 55.845 },
  { id: 'sodium', name: 'Sodium', cell: 'bcc', a: 4.2906, molarMass: 22.99 },
  { id: 'tungsten', name: 'Tungsten', cell: 'bcc', a: 3.1652, molarMass: 183.84 },
  { id: 'copper', name: 'Copper', cell: 'fcc', a: 3.6149, molarMass: 63.546 },
  { id: 'aluminium', name: 'Aluminium', cell: 'fcc', a: 4.0495, molarMass: 26.982 },
  { id: 'gold', name: 'Gold', cell: 'fcc', a: 4.0782, molarMass: 196.97 },
];

export const AVOGADRO = 6.02214076e23;

/** Density in g/cm³ from ρ = nM / (N_A a³). */
export function cellDensity(m: Metal): number {
  const aCm = m.a * 1e-8;
  return (UNIT_CELLS[m.cell].atoms * m.molarMass) / (AVOGADRO * aCm ** 3);
}

// ---------------------------------------------------------------------------
// Heating curve: 1 g of water from -20 °C, at 1 atm
// ---------------------------------------------------------------------------

export const WATER_HEATING = {
  start: -20,
  end: 130,
  /** Specific heats, J/(g·K). */
  cIce: 2.09,
  cWater: 4.18,
  cSteam: 2.01,
  /** Latent heats, J/g. */
  Lf: 334,
  Lv: 2257,
};

export type HeatingStage = 'solid' | 'melting' | 'liquid' | 'boiling' | 'gas';

/** Temperature (°C) and stage after adding q joules to 1 g of ice at the start temperature. */
export function heatingCurve(q: number): { T: number; phase: HeatingStage } {
  const c = WATER_HEATING;
  let left = Math.max(0, q);
  const step = (cp: number, from: number, to: number) => {
    const need = cp * (to - from);
    if (left <= need) return { done: true, T: from + left / cp };
    left -= need;
    return { done: false, T: to };
  };
  let r = step(c.cIce, c.start, 0);
  if (r.done) return { T: r.T, phase: 'solid' };
  if (left < c.Lf) return { T: 0, phase: 'melting' };
  left -= c.Lf;
  r = step(c.cWater, 0, 100);
  if (r.done) return { T: r.T, phase: 'liquid' };
  if (left < c.Lv) return { T: 100, phase: 'boiling' };
  left -= c.Lv;
  return { T: 100 + left / c.cSteam, phase: 'gas' };
}

/** Total heat (J) to take 1 g of water from the start to the end temperature. */
export function heatingTotal(): number {
  const c = WATER_HEATING;
  return c.cIce * (0 - c.start) + c.Lf + c.cWater * 100 + c.Lv + c.cSteam * (c.end - 100);
}

// ---------------------------------------------------------------------------
// Mass–energy equivalence
// ---------------------------------------------------------------------------

export const C = 299_792_458;
const TNT_KILOTONNE = 4.184e12;
/** Average US household electricity use, about 10,500 kWh per year (EIA, 2022). */
const HOUSEHOLD_YEAR_J = 10_500 * 3.6e6;

/** E = mc² for a mass in kilograms, with everyday comparisons. */
export function massEnergy(kg: number) {
  const joules = kg * C * C;
  return { joules, kilotonnesTNT: joules / TNT_KILOTONNE, householdYears: joules / HOUSEHOLD_YEAR_J };
}

// ---------------------------------------------------------------------------
// Reynolds number: Re = ρ v L / μ
// ---------------------------------------------------------------------------

export interface Fluid {
  id: string;
  name: string;
  /** Density, kg/m³, near 20 °C. */
  rho: number;
  /** Dynamic viscosity, Pa·s, near 20 °C. */
  mu: number;
}

export const FLUIDS: Fluid[] = [
  { id: 'air', name: 'Air', rho: 1.204, mu: 1.81e-5 },
  { id: 'water', name: 'Water', rho: 998.2, mu: 1.002e-3 },
  { id: 'olive-oil', name: 'Olive oil', rho: 911, mu: 0.084 },
  // Honey varies widely with water content and temperature; this is a typical value.
  { id: 'honey', name: 'Honey', rho: 1420, mu: 10 },
];

export type FlowRegime = 'laminar' | 'transitional' | 'turbulent';

/** Reynolds number for a fluid moving at v (m/s) past or through something L metres across. */
export function reynolds(f: Fluid, v: number, L: number): number {
  return (f.rho * v * L) / f.mu;
}

/** Regime for flow in a pipe, using the usual 2,300 and 4,000 thresholds. */
export function regime(re: number): FlowRegime {
  return re < 2300 ? 'laminar' : re < 4000 ? 'transitional' : 'turbulent';
}

export type Special = 'triple' | 'critical';

/**
 * Whether (T, p) sits on a coexistence line or a special point, within a small
 * tolerance (log-pressure and kelvin), so readouts can say "solid and gas coexist"
 * rather than picking a side of a line the reader has landed on.
 */
export function onBoundary(s: Substance, T: number, p: number, tolLogP = 0.02, tolT = 0.5): Special | Boundary | null {
  const near = (pt: Point) => Math.abs(T - pt.T) <= tolT && Math.abs(Math.log(p / pt.p)) <= tolLogP * 3;
  if (near(s.triple)) return 'triple';
  if (near(s.critical)) return 'critical';
  for (const b of ['sublimation', 'melting', 'vaporization'] as Boundary[]) {
    const pb = boundaryPressure(s, b, T);
    if (pb !== null && Math.abs(Math.log(p / pb)) <= tolLogP) return b;
  }
  return null;
}

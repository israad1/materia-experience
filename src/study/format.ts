/** Number formatting for Study mode readouts. Pure, unit-tested. */

const ATM = 101_325;

/** Significant-figure formatting with thousands separators. */
export function sig(x: number, digits = 3): string {
  if (x === 0 || !Number.isFinite(x)) return String(x);
  const p = Math.floor(Math.log10(Math.abs(x)));
  const decimals = Math.max(0, digits - 1 - p);
  return x.toLocaleString('en-GB', { maximumFractionDigits: decimals, minimumFractionDigits: decimals > 0 && Math.abs(x) < 1e4 ? Math.min(decimals, digits - 1) : 0 });
}

/** Scientific notation with Unicode superscripts, e.g. 8.99 × 10¹³. */
export function sci(x: number, digits = 3): string {
  if (x === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(x)));
  if (e >= -2 && e < 6) return sig(x, digits);
  const m = x / 10 ** e;
  const sup = String(e).replace(/[-0-9]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
  return `${m.toFixed(digits - 1)} × 10${sup}`;
}

/** Pressure in the most readable SI unit, with atmospheres where they help intuition. */
export function pressure(p: number): string {
  const si = p >= 1e6 ? `${sig(p / 1e6)} MPa` : p >= 1e3 ? `${sig(p / 1e3)} kPa` : `${sig(p)} Pa`;
  const atm = p / ATM;
  return atm >= 0.01 && atm < 10_000 ? `${si} (${sig(atm)} atm)` : si;
}

/** Short pressure label for axis ticks: 0.1 Pa, 10 Pa, 1 kPa, 100 MPa. */
export function pressureTick(p: number): string {
  const n = (v: number) => String(Number(v.toPrecision(2)));
  if (p >= 1e6) return `${n(p / 1e6)} MPa`;
  if (p >= 1e3) return `${n(p / 1e3)} kPa`;
  return `${n(p)} Pa`;
}

export const toC = (K: number) => K - 273.15;

/** Temperature in °C with kelvin alongside. */
export function temperature(K: number): string {
  const r1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace('-0.0', '0.0').replace('-', '−');
  return `${r1(toC(K))} °C (${r1(K)} K)`;
}

/** Mass in the most readable unit, from kilograms. */
export function mass(kg: number): string {
  // A hair of tolerance so 0.000999999… (from log sliders) reads as 1.00 g, not 1,000 mg.
  const at = (unit: number) => kg >= unit * (1 - 1e-9);
  if (at(1)) return `${sig(kg)} kg`;
  if (at(1e-3)) return `${sig(kg * 1e3)} g`;
  if (at(1e-6)) return `${sig(kg * 1e6)} mg`;
  return `${sig(kg * 1e9)} µg`;
}

/** Map a 0–1 slider position onto a log range, and back. */
export const logLerp = (t: number, lo: number, hi: number) => lo * (hi / lo) ** t;
export const logInv = (v: number, lo: number, hi: number) => Math.log(v / lo) / Math.log(hi / lo);

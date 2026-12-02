import { describe, expect, it } from 'vitest';
import { logInv, logLerp, mass, pressure, pressureTick, sci, sig, temperature } from '../../src/study/format';

describe('study formatting', () => {
  it('rounds to significant figures', () => {
    expect(sig(3.14159)).toBe('3.14');
    expect(sig(101325)).toBe('101,325');
    expect(sig(0.000123456)).toBe('0.000123');
  });
  it('writes large and tiny numbers in scientific notation', () => {
    expect(sci(8.98755e13)).toBe('8.99 × 10¹³');
    expect(sci(1.2e-7)).toBe('1.20 × 10⁻⁷');
    expect(sci(4200)).toBe('4,200');
  });
  it('picks a readable pressure unit and adds atmospheres', () => {
    expect(pressure(101_325)).toBe('101 kPa (1.00 atm)');
    expect(pressure(22.064e6)).toBe('22.1 MPa (218 atm)');
    expect(pressure(611.657)).toBe('612 Pa');
  });
  it('labels axis decades cleanly', () => {
    expect([0.1, 10, 1000, 1e5, 1e8].map(pressureTick)).toEqual(['0.1 Pa', '10 Pa', '1 kPa', '100 kPa', '100 MPa']);
  });
  it('shows temperature in both scales with a true minus sign', () => {
    expect(temperature(273.15)).toBe('0.0 °C (273.2 K)');
    expect(temperature(194.686)).toBe('−78.5 °C (194.7 K)');
  });
  it('formats masses', () => {
    expect(mass(0.001)).toBe('1.00 g');
    expect(mass(2.5e-7)).toBe('250 µg');
    expect(mass(0.0009999999999)).toBe('1.00 g');
  });
  it('maps sliders onto log ranges reversibly', () => {
    expect(logLerp(0.5, 1, 100)).toBeCloseTo(10);
    expect(logInv(logLerp(0.3, 0.1, 2e8), 0.1, 2e8)).toBeCloseTo(0.3);
  });
});

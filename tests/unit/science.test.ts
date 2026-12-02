import { describe, expect, it } from 'vitest';
import {
  SUBSTANCES,
  boundaryPressure,
  phaseAt,
  UNIT_CELLS,
  METALS,
  cellDensity,
  heatingCurve,
  WATER_HEATING,
  massEnergy,
  FLUIDS,
  reynolds,
  regime,
  onBoundary,
} from '../../src/study/science';

const ATM = 101_325;

describe('phase boundaries match reference data', () => {
  const water = SUBSTANCES.water;
  const co2 = SUBSTANCES.co2;

  it('water boils at 100 °C at one atmosphere', () => {
    // IAPWS: Tsat(101.325 kPa) = 373.124 K.
    expect(boundaryPressure(water, 'vaporization', 373.124)! / ATM).toBeCloseTo(1, 3);
  });

  it('water vapour pressure at 25 °C is about 3.17 kPa', () => {
    expect(boundaryPressure(water, 'vaporization', 298.15)! / 1000).toBeCloseTo(3.17, 1);
  });

  it('the vaporization curve runs from the triple point to the critical point', () => {
    expect(boundaryPressure(water, 'vaporization', water.triple.T)! / water.triple.p).toBeCloseTo(1, 2);
    expect(boundaryPressure(water, 'vaporization', water.critical.T)! / water.critical.p).toBeCloseTo(1, 5);
    expect(boundaryPressure(co2, 'vaporization', co2.triple.T)! / co2.triple.p).toBeCloseTo(1, 2);
    expect(boundaryPressure(co2, 'vaporization', co2.critical.T)! / co2.critical.p).toBeCloseTo(1, 5);
  });

  it('ice melts near 0 °C at one atmosphere, and pressure lowers its melting point', () => {
    // Melting pressure at 273.15 K is a few MPa below... find T where p_melt = 1 atm.
    const pAt = (T: number) => boundaryPressure(water, 'melting', T)!;
    expect(pAt(273.16)).toBeCloseTo(water.triple.p, 0);
    expect(pAt(273.15)).toBeGreaterThan(ATM); // 10 mK below the triple point already needs > 1 atm
    expect(pAt(263.15)).toBeGreaterThan(100e6); // ~110 MPa to melt ice at -10 °C
    expect(pAt(263.15)).toBeLessThan(120e6);
  });

  it('dry ice sublimes at about -78.5 °C at one atmosphere', () => {
    expect(boundaryPressure(co2, 'sublimation', 194.686)! / ATM).toBeCloseTo(1, 2);
  });

  it('water sublimation pressure meets the triple point', () => {
    expect(boundaryPressure(water, 'sublimation', water.triple.T)! / water.triple.p).toBeCloseTo(1, 3);
  });
});

describe('phaseAt', () => {
  const water = SUBSTANCES.water;
  const co2 = SUBSTANCES.co2;
  it('classifies everyday water states', () => {
    expect(phaseAt(water, 298.15, ATM)).toBe('liquid');
    expect(phaseAt(water, 263.15, ATM)).toBe('solid');
    expect(phaseAt(water, 393.15, ATM)).toBe('gas');
    expect(phaseAt(water, 298.15, 1000)).toBe('gas'); // below vapour pressure: water boils at room temperature
    expect(phaseAt(water, 700, 30e6)).toBe('supercritical');
  });
  it('CO2 has no liquid at one atmosphere', () => {
    for (const T of [180, 200, 216, 250, 300]) expect(phaseAt(co2, T, ATM)).not.toBe('liquid');
    expect(phaseAt(co2, 250, 3e6)).toBe('liquid');
    expect(phaseAt(co2, 320, 10e6)).toBe('supercritical');
  });
});

describe('unit cells', () => {
  it('have the textbook atoms per cell, coordination and packing fraction', () => {
    expect(UNIT_CELLS.sc).toMatchObject({ atoms: 1, coordination: 6 });
    expect(UNIT_CELLS.bcc).toMatchObject({ atoms: 2, coordination: 8 });
    expect(UNIT_CELLS.fcc).toMatchObject({ atoms: 4, coordination: 12 });
    expect(UNIT_CELLS.sc.packing).toBeCloseTo(0.5236, 4);
    expect(UNIT_CELLS.bcc.packing).toBeCloseTo(0.6802, 4);
    expect(UNIT_CELLS.fcc.packing).toBeCloseTo(0.7405, 4);
  });

  it('predict real metal densities from the lattice constant', () => {
    const measured: Record<string, number> = { polonium: 9.2, iron: 7.87, sodium: 0.968, tungsten: 19.25, copper: 8.96, aluminium: 2.70, gold: 19.3 };
    for (const m of METALS) {
      // Within 1.5% of the handbook density.
      expect(Math.abs(cellDensity(m) / measured[m.id] - 1), m.id).toBeLessThan(0.015);
    }
  });
});

describe('heating curve of water', () => {
  it('starts at the initial temperature and plateaus at melting and boiling', () => {
    const c = WATER_HEATING;
    expect(heatingCurve(0).T).toBeCloseTo(c.start, 6);
    const toMelt = c.cIce * (0 - c.start);
    expect(heatingCurve(toMelt + 1).T).toBeCloseTo(0, 6);
    expect(heatingCurve(toMelt + 1).phase).toBe('melting');
    expect(heatingCurve(toMelt + c.Lf - 1).T).toBeCloseTo(0, 6);
    const toBoil = toMelt + c.Lf + c.cWater * 100;
    expect(heatingCurve(toBoil - 1).phase).toBe('liquid');
    expect(heatingCurve(toBoil + 10).T).toBeCloseTo(100, 6);
    expect(heatingCurve(toBoil + c.Lv + c.cSteam * 20).T).toBeCloseTo(120, 6);
  });
  it('boiling takes far more energy than melting', () => {
    expect(WATER_HEATING.Lv / WATER_HEATING.Lf).toBeGreaterThan(6);
  });
});

describe('mass–energy equivalence', () => {
  it('one gram is about 9 × 10^13 J, roughly 21 kilotonnes of TNT', () => {
    const e = massEnergy(0.001);
    expect(e.joules).toBeCloseTo(8.98755e13, -9);
    expect(e.kilotonnesTNT).toBeCloseTo(21.5, 1);
  });
});


describe('Reynolds number', () => {
  const by = (id: string) => FLUIDS.find((f) => f.id === id)!;
  it('water at 1 m/s through a 1 cm pipe is about 10,000 and turbulent', () => {
    const re = reynolds(by('water'), 1, 0.01);
    expect(re).toBeGreaterThan(9900);
    expect(re).toBeLessThan(10_000);
    expect(regime(re)).toBe('turbulent');
  });
  it('honey at the same speed and size is laminar', () => {
    expect(regime(reynolds(by('honey'), 1, 0.01))).toBe('laminar');
  });
  it('uses the standard pipe-flow thresholds', () => {
    expect(regime(2299)).toBe('laminar');
    expect(regime(3000)).toBe('transitional');
    expect(regime(4000)).toBe('turbulent');
  });
});

describe('onBoundary', () => {
  const { water, co2 } = SUBSTANCES;
  it('recognises special points', () => {
    expect(onBoundary(water, 273.16, 611.657)).toBe('triple');
    expect(onBoundary(co2, 304.1282, 7.3773e6)).toBe('critical');
  });
  it('recognises coexistence lines', () => {
    expect(onBoundary(co2, 194.686, ATM)).toBe('sublimation');
    expect(onBoundary(water, 373.124, ATM)).toBe('vaporization');
    expect(onBoundary(water, 263.15, boundaryPressure(water, 'melting', 263.15)!)).toBe('melting');
  });
  it('is null away from any line', () => {
    expect(onBoundary(water, 298.15, ATM)).toBeNull();
  });
});

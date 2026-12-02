import { describe, expect, it } from 'vitest';
import { MATERIAL_IDS, PARAM_KEYS, PARAM_SPECS, PRESETS, decodeLabState, defaultLabState, encodeLabState, parsePercent } from '../../src/lab/params';

describe('laboratory parameters', () => {
  it('defines a spec for every parameter and in-range presets for every material', () => {
    expect(PARAM_SPECS.map((s) => s.key).sort()).toEqual([...PARAM_KEYS].sort());
    for (const id of MATERIAL_IDS) {
      for (const k of PARAM_KEYS) {
        const v = PRESETS[id].params[k];
        expect(v, `${id}.${k}`).toBeGreaterThanOrEqual(0);
        expect(v, `${id}.${k}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('presets are distinct materials, not relabelled copies', () => {
    const sigs = new Set(MATERIAL_IDS.map((id) => JSON.stringify(PRESETS[id])));
    expect(sigs.size).toBe(MATERIAL_IDS.length);
  });

  it('parses percentages strictly', () => {
    expect(parsePercent('50')).toBe(0.5);
    expect(parsePercent('250')).toBe(1);
    expect(parsePercent('-20')).toBe(0);
    expect(parsePercent('abc')).toBeNull();
    expect(parsePercent('1e3')).toBeNull();
    expect(parsePercent('')).toBeNull();
    expect(parsePercent(null)).toBeNull();
    expect(parsePercent('99999999')).toBeNull();
  });

  it('round-trips a configuration through the URL', () => {
    const s = defaultLabState('plasma');
    s.params.gravity = 0.73;
    const back = decodeLabState(encodeLabState(s));
    expect(back?.material).toBe('plasma');
    expect(back?.params.gravity).toBeCloseTo(0.73);
    expect(back?.params.temperature).toBeCloseTo(s.params.temperature, 2);
  });

  it('validates hostile or malformed URLs', () => {
    const s = decodeLabState(new URLSearchParams('mat=<script>&tmp=9999&grv=NaN&vis=12.5'));
    expect(s?.material).toBe('mercury');
    expect(s?.params.temperature).toBe(1);
    expect(s?.params.gravity).toBe(PRESETS.mercury.params.gravity);
    expect(s?.params.viscosity).toBeCloseTo(0.125);
  });

  it('returns null when the URL carries no lab state', () => {
    expect(decodeLabState(new URLSearchParams('utm_source=x'))).toBeNull();
  });
});

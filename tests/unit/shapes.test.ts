import { describe, expect, it } from 'vitest';
import { fromMask, lattice, mulberry32, sphereShell, vortex } from '../../src/graphics/geometry/shapes';
import { BlobField } from '../../src/graphics/simulation/blobs';
import { PRESETS } from '../../src/lab/params';

describe('particle shapes', () => {
  it('fills every particle slot with finite positions', () => {
    for (const make of [lattice, sphereShell, vortex]) {
      const a = make(1024, mulberry32(1));
      expect(a.length).toBe(4096);
      expect(a.every(Number.isFinite)).toBe(true);
    }
  });

  it('keeps the lattice inside the crystal volume', () => {
    const a = lattice(4000, mulberry32(2));
    for (let i = 0; i < a.length; i += 4) expect(Math.hypot(a[i], a[i + 1], a[i + 2])).toBeLessThan(1.6);
  });

  it('samples only filled pixels of a mask', () => {
    const w = 10, h = 4;
    const mask = new Uint8ClampedArray(w * h * 4);
    mask[(1 * w + 2) * 4 + 3] = 255; // single filled pixel at (2,1)
    const a = fromMask(mask, w, h, 50, mulberry32(3), 10);
    for (let i = 0; i < a.length; i += 4) {
      expect(a[i]).toBeGreaterThanOrEqual(-3);
      expect(a[i]).toBeLessThanOrEqual(-2);
    }
  });
});

describe('droplet dynamics', () => {
  const settle = (params = PRESETS.mercury.params, seconds = 4) => {
    const f = new BlobField();
    for (let i = 0; i < seconds * 60; i++) f.step(1 / 60, params);
    return f;
  };

  it('stays bounded and finite under extreme parameters', () => {
    const extreme = { ...PRESETS.plasma.params, temperature: 1, turbulence: 1, gravity: 1, viscosity: 0, speed: 1 };
    const f = settle(extreme, 10);
    for (let i = 0; i < 6; i++) {
      const [x, y, z] = [f.data[i * 4], f.data[i * 4 + 1], f.data[i * 4 + 2]];
      expect(Number.isFinite(x + y + z)).toBe(true);
      expect(Math.hypot(x, y, z)).toBeLessThan(1.31);
    }
  });

  it('gravity measurably lowers the droplets', () => {
    const meanY = (f: BlobField) => [1, 2, 3, 4, 5].reduce((s, i) => s + f.data[i * 4 + 1], 0) / 5;
    const none = settle({ ...PRESETS.mercury.params, gravity: 0, turbulence: 0 });
    const heavy = settle({ ...PRESETS.mercury.params, gravity: 1, turbulence: 0 });
    expect(meanY(heavy)).toBeLessThan(meanY(none) - 0.05);
  });

  it('pressure compresses droplet radii', () => {
    const lo = settle({ ...PRESETS.mercury.params, pressure: 0 }, 0.1);
    const hi = settle({ ...PRESETS.mercury.params, pressure: 1 }, 0.1);
    expect(hi.data[3]).toBeLessThan(lo.data[3]);
  });

  it('viscosity damps motion', () => {
    const thin = settle({ ...PRESETS.mercury.params, viscosity: 0, turbulence: 0.8 });
    const thick = settle({ ...PRESETS.mercury.params, viscosity: 1, turbulence: 0.8 });
    expect(thick.energy).toBeLessThan(thin.energy);
  });
});

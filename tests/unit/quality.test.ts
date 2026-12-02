import { describe, expect, it } from 'vitest';
import { AdaptiveQuality, TIERS, detectTier, lowerTier, resolveTier, type Capabilities } from '../../src/performance/quality';

const caps = (o: Partial<Capabilities> = {}): Capabilities => ({
  webgl2: true, floatTargets: true, gpu: 'ANGLE (Apple, Apple M2 Pro, OpenGL 4.1)', cores: 10, memoryGb: 8, coarsePointer: false, screenArea: 1440 * 900, ...o,
});

describe('tier detection', () => {
  it('picks high for a capable desktop GPU', () => expect(detectTier(caps())).toBe('high'));
  it('picks low for software rendering', () => expect(detectTier(caps({ gpu: 'Google SwiftShader' }))).toBe('low'));
  it('picks low without float render targets', () => expect(detectTier(caps({ floatTargets: false }))).toBe('low'));
  it('picks balanced for integrated graphics', () => expect(detectTier(caps({ gpu: 'Intel(R) Iris(R) Xe Graphics' }))).toBe('balanced'));
  it('is conservative on touch devices', () => {
    expect(detectTier(caps({ coarsePointer: true, cores: 4 }))).toBe('low');
    expect(detectTier(caps({ coarsePointer: true, cores: 8, gpu: 'Apple GPU' }))).toBe('balanced');
  });
  it('respects an explicit preference', () => {
    expect(resolveTier('low', 'high')).toBe('low');
    expect(resolveTier('auto', 'balanced')).toBe('balanced');
  });
  it('orders tiers by cost', () => {
    expect(TIERS.high.particleSide).toBeGreaterThan(TIERS.balanced.particleSide);
    expect(TIERS.balanced.steps).toBeGreaterThan(TIERS.low.steps);
    expect(lowerTier('high')).toBe('balanced');
    expect(lowerTier('low')).toBe('low');
  });
});

describe('adaptive quality', () => {
  const run = (q: AdaptiveQuality, ms: number, seconds: number, auto = true) => {
    let tierDown = false;
    for (let t = 0; t < seconds * 1000; t += ms) tierDown = q.update(ms, auto).tierDown || tierDown;
    return tierDown;
  };

  it('ignores a single long frame', () => {
    const q = new AdaptiveQuality();
    run(q, 16.7, 1);
    q.update(100, true);
    run(q, 16.7, 0.2);
    expect(q.scale).toBe(1);
  });

  it('scales down under sustained load, but not below the floor', () => {
    const q = new AdaptiveQuality();
    run(q, 33, 10, false);
    expect(q.scale).toBeCloseTo(0.55, 5);
  });

  it('requests a lower tier only in auto mode, after sitting at the floor', () => {
    expect(run(new AdaptiveQuality(), 40, 12, true)).toBe(true);
    expect(run(new AdaptiveQuality(), 40, 12, false)).toBe(false);
  });

  it('recovers slowly (asymmetric hysteresis)', () => {
    const q = new AdaptiveQuality();
    run(q, 33, 3, false);
    const low = q.scale;
    run(q, 8, 1, false);
    expect(q.scale).toBe(low); // one fast second is not enough
    run(q, 8, 10, false);
    expect(q.scale).toBeGreaterThan(low);
  });

  it('does not oscillate around the target', () => {
    const q = new AdaptiveQuality();
    let changes = 0;
    let prev = q.scale;
    for (let i = 0; i < 2000; i++) {
      q.update(i % 2 ? 15.5 : 18.5, true);
      if (q.scale !== prev) changes++;
      prev = q.scale;
    }
    expect(changes).toBe(0);
  });
});

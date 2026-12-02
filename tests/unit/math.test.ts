import { describe, expect, it } from 'vitest';
import { clamp, coverage, segment, smoothstep, stickyProgress } from '../../src/utilities/math';

describe('math utilities', () => {
  it('clamps and smoothsteps safely, including reversed edges', () => {
    expect(clamp(2)).toBe(1);
    expect(clamp(-1)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5);
    expect(smoothstep(1, 0, 0.25)).toBeCloseTo(1 - smoothstep(0, 1, 0.25));
    expect(smoothstep(0.5, 0.5, 0.6)).toBe(1);
  });

  it('computes viewport coverage of a section', () => {
    expect(coverage(0, 1000, 0, 800)).toBe(1);
    expect(coverage(1000, 1000, 600, 800)).toBeCloseTo(0.5);
    expect(coverage(5000, 1000, 0, 800)).toBe(0);
  });

  it('computes sticky progress across the scrollable span', () => {
    expect(stickyProgress(1000, 3000, 1000, 1000)).toBe(0);
    expect(stickyProgress(1000, 3000, 2000, 1000)).toBeCloseTo(0.5);
    expect(stickyProgress(1000, 3000, 9000, 1000)).toBe(1);
  });

  it('segments progress into adjacent keys with a hold', () => {
    expect(segment(0, 4)).toEqual({ a: 0, b: 1, t: 0 });
    const end = segment(1, 4);
    expect(end.a).toBe(2);
    expect(end.b).toBe(3);
    expect(end.t).toBeCloseTo(1);
    // Within the hold, the blend has not started.
    expect(segment(0.1, 4, 0.35).t).toBe(0);
  });
});

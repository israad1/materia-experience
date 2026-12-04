// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
vi.mock('../../src/platform/shell', () => ({ mountShell: () => document.body.appendChild(document.createElement('main')), hero: () => document.createElement('section'), section: () => document.createElement('section') }));
const { parseNumber, isCorrect } = await import('../../src/platform/academy/main');

describe('answer checking', () => {
  it('parses common ways of typing numbers', () => {
    expect(parseNumber('3.14')).toBe(3.14);
    expect(parseNumber('3,14')).toBe(3.14);
    expect(parseNumber('−0.5')).toBe(-0.5);
    expect(parseNumber('8.7e5')).toBe(8.7e5);
    expect(parseNumber('8.7×10^5')).toBe(8.7e5);
    expect(parseNumber('873,730')).toBe(873730);
    expect(parseNumber('28.44°')).toBe(28.44);
    expect(parseNumber('abc')).toBeNaN();
  });
  it('accepts answers within the relative tolerance only', () => {
    const p = { q: '', answer: 100, unit: '', tol: 0.01, solution: [] };
    expect(isCorrect(p, 100.9)).toBe(true);
    expect(isCorrect(p, 101.1)).toBe(false);
  });
});

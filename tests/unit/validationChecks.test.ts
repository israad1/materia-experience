import { describe, expect, it } from 'vitest';
import { CHECKS } from '../../src/platform/validation/checks';

describe('in-browser benchmarks', () => {
  for (const c of CHECKS)
    it(c.name, () => {
      const r = c.run();
      expect(r.pass, r.value).toBe(true);
    }, 30000);
});

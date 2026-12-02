import { describe, expect, it, vi } from 'vitest';
import { Store, parsePrefs } from '../../src/app/store';
import { defaultLabState } from '../../src/lab/params';

describe('store', () => {
  it('notifies subscribers with previous state', () => {
    const s = new Store({ quality: 'auto', tier: 'high', motion: 'full', lab: defaultLabState(), labRunning: true, gfx: 'pending', renderer: '' });
    const fn = vi.fn();
    s.subscribe(fn);
    s.set({ motion: 'paused' });
    expect(fn).toHaveBeenCalledOnce();
    expect(fn.mock.calls[0][0].motion).toBe('paused');
    expect(fn.mock.calls[0][1].motion).toBe('full');
  });

  it('parses stored preferences defensively', () => {
    expect(parsePrefs(null)).toEqual({});
    expect(parsePrefs('{bad json')).toEqual({});
    expect(parsePrefs('{"quality":"ultra","motion":"reduced"}')).toEqual({ motion: 'reduced' });
    expect(parsePrefs('{"quality":"low","motion":"paused"}')).toEqual({ quality: 'low', motion: 'paused' });
  });
});

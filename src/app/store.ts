/**
 * Shared UI state. Deliberately tiny: a typed value with subscribers.
 * GPU simulation state never lives here; the engine reads this store once
 * per frame and UI code never re-renders from the frame loop.
 */
import { defaultLabState, type LabState } from '../lab/params';
import type { QualityPreference, Tier } from '../performance/quality';

export type MotionMode = 'full' | 'reduced' | 'paused';

export interface AppState {
  quality: QualityPreference;
  /** Tier actually in use (resolved from preference, capabilities and adaptation). */
  tier: Tier;
  motion: MotionMode;
  lab: LabState;
  labRunning: boolean;
  gfx: 'pending' | 'webgl2' | 'static';
  renderer: string;
}

type Listener = (s: AppState, prev: AppState) => void;

export class Store {
  private state: AppState;
  private listeners = new Set<Listener>();
  constructor(initial: AppState) {
    this.state = initial;
  }
  get(): AppState {
    return this.state;
  }
  set(patch: Partial<AppState>): void {
    const prev = this.state;
    this.state = { ...prev, ...patch };
    this.listeners.forEach((l) => l(this.state, prev));
  }
  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

const PREF_KEY = 'materia:prefs:v1';

export interface StoredPrefs {
  quality?: QualityPreference;
  motion?: MotionMode;
}

export function parsePrefs(raw: string | null): StoredPrefs {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: StoredPrefs = {};
    if (['auto', 'high', 'balanced', 'low'].includes(v.quality as string)) out.quality = v.quality as QualityPreference;
    if (['full', 'reduced', 'paused'].includes(v.motion as string)) out.motion = v.motion as MotionMode;
    return out;
  } catch {
    return {};
  }
}

export function loadPrefs(): StoredPrefs {
  try {
    return parsePrefs(localStorage.getItem(PREF_KEY));
  } catch {
    return {};
  }
}

export function savePrefs(p: StoredPrefs): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable (private mode): preferences simply don't persist */
  }
}

export function createStore(systemReducedMotion: boolean): Store {
  const prefs = loadPrefs();
  return new Store({
    quality: prefs.quality ?? 'auto',
    tier: 'balanced',
    motion: prefs.motion ?? (systemReducedMotion ? 'reduced' : 'full'),
    lab: defaultLabState(),
    labRunning: true,
    gfx: 'pending',
    renderer: '',
  });
}

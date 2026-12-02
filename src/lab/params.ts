/**
 * Laboratory parameter model. Pure data and validation — no rendering here.
 * Every parameter is normalised to [0, 1]; the renderer maps it to shader
 * uniforms (see docs/GRAPHICS_ARCHITECTURE.md, "Laboratory mapping").
 */
import { clamp } from '../utilities/math';

export const PARAM_KEYS = [
  'temperature',
  'pressure',
  'gravity',
  'viscosity',
  'turbulence',
  'tension',
  'density',
  'reflectivity',
  'refraction',
  'roughness',
  'speed',
] as const;

export type ParamKey = (typeof PARAM_KEYS)[number];
export type PhysicalParams = Record<ParamKey, number>;

export interface ParamSpec {
  key: ParamKey;
  label: string;
  /** What the control visibly does, used as the slider's accessible description. */
  effect: string;
}

export const PARAM_SPECS: readonly ParamSpec[] = [
  { key: 'temperature', label: 'Temperature', effect: 'Heats the surface: it glows from deep red to white and moves faster.' },
  { key: 'pressure', label: 'Pressure', effect: 'Compresses the volume and tightens the surface ripples.' },
  { key: 'gravity', label: 'Gravity', effect: 'Pulls the droplets downward so the mass sags and stretches.' },
  { key: 'viscosity', label: 'Viscosity', effect: 'Thickens the fluid: droplets slow down and settle more heavily.' },
  { key: 'turbulence', label: 'Turbulence', effect: 'Adds restless displacement and random forces to the surface.' },
  { key: 'tension', label: 'Surface tension', effect: 'Pulls droplets together and smooths the joins between them.' },
  { key: 'density', label: 'Particle density', effect: 'Sets how many vapour particles orbit the material.' },
  { key: 'reflectivity', label: 'Reflectivity', effect: 'Scales how strongly the studio lights reflect on the surface.' },
  { key: 'refraction', label: 'Refraction', effect: 'Lets light pass through and bend; higher values bend more.' },
  { key: 'roughness', label: 'Roughness', effect: 'Softens reflections from mirror-sharp to satin.' },
  { key: 'speed', label: 'Simulation speed', effect: 'Scales the passage of time for the whole simulation.' },
];

export const MATERIAL_IDS = ['mercury', 'titanium', 'obsidian', 'crystal', 'plasma', 'glass', 'ferrofluid'] as const;
export type MaterialId = (typeof MATERIAL_IDS)[number];

/** Optical properties not exposed as sliders; they define what a material *is*. */
export interface MaterialOptics {
  base: [number, number, number];
  metal: number;
  film: number;
  spikes: number;
  facet: number;
  tint: [number, number, number];
}

export interface MaterialPreset {
  id: MaterialId;
  name: string;
  note: string;
  optics: MaterialOptics;
  params: PhysicalParams;
}

const p = (o: Partial<PhysicalParams>): PhysicalParams => ({
  temperature: 0.08,
  pressure: 0.35,
  gravity: 0.25,
  viscosity: 0.3,
  turbulence: 0.25,
  tension: 0.7,
  density: 0.35,
  reflectivity: 0.9,
  refraction: 0,
  roughness: 0.06,
  speed: 0.5,
  ...o,
});

export const PRESETS: Record<MaterialId, MaterialPreset> = {
  mercury: {
    id: 'mercury',
    name: 'Mercury',
    note: 'Liquid metal. Mirror surface, high tension.',
    optics: { base: [0.86, 0.87, 0.89], metal: 1, film: 0, spikes: 0, facet: 0, tint: [1, 1, 1] },
    params: p({}),
  },
  titanium: {
    id: 'titanium',
    name: 'Titanium',
    note: 'Anodised oxide film, brushed satin finish.',
    optics: { base: [0.62, 0.61, 0.6], metal: 1, film: 0.45, spikes: 0, facet: 0, tint: [1, 1, 1] },
    params: p({ viscosity: 0.85, turbulence: 0.08, roughness: 0.32, tension: 0.9, speed: 0.3 }),
  },
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian',
    note: 'Volcanic glass. Black, glossy, nearly still.',
    optics: { base: [0.015, 0.015, 0.02], metal: 0, film: 0.12, spikes: 0, facet: 0.35, tint: [1, 1, 1] },
    params: p({ viscosity: 0.95, turbulence: 0.04, reflectivity: 1, roughness: 0.03, speed: 0.2, gravity: 0.1 }),
  },
  crystal: {
    id: 'crystal',
    name: 'Crystal',
    note: 'Faceted, transparent, splits light into colour.',
    optics: { base: [0.95, 0.97, 1], metal: 0, film: 0, spikes: 0, facet: 1, tint: [0.92, 0.97, 1] },
    params: p({ viscosity: 0.9, turbulence: 0.05, refraction: 0.85, roughness: 0.02, speed: 0.25, density: 0.5 }),
  },
  plasma: {
    id: 'plasma',
    name: 'Plasma',
    note: 'Ionised and incandescent. Hot enough to glow.',
    optics: { base: [0.08, 0.05, 0.04], metal: 0.6, film: 0, spikes: 0, facet: 0, tint: [1, 1, 1] },
    params: p({ temperature: 0.92, turbulence: 0.7, viscosity: 0.1, tension: 0.45, density: 0.75, speed: 0.75, gravity: 0 }),
  },
  glass: {
    id: 'glass',
    name: 'Liquid glass',
    note: 'Molten silica: clear, slow, refractive.',
    optics: { base: [0.9, 0.95, 0.97], metal: 0, film: 0, spikes: 0, facet: 0, tint: [0.86, 0.95, 0.97] },
    params: p({ refraction: 0.65, viscosity: 0.6, roughness: 0.02, turbulence: 0.18, tension: 0.8 }),
  },
  ferrofluid: {
    id: 'ferrofluid',
    name: 'Ferrofluid',
    note: 'Magnetic suspension. Spikes along field lines.',
    optics: { base: [0.09, 0.09, 0.1], metal: 0.8, film: 0.05, spikes: 1, facet: 0, tint: [1, 1, 1] },
    params: p({ tension: 0.95, viscosity: 0.45, turbulence: 0.15, roughness: 0.12, gravity: 0.35 }),
  },
};

export const DEFAULT_MATERIAL: MaterialId = 'mercury';

export interface LabState {
  material: MaterialId;
  params: PhysicalParams;
}

export const defaultLabState = (material: MaterialId = DEFAULT_MATERIAL): LabState => ({
  material,
  params: { ...PRESETS[material].params },
});

export const isMaterialId = (v: unknown): v is MaterialId =>
  typeof v === 'string' && (MATERIAL_IDS as readonly string[]).includes(v);

/** Short URL keys so shared links stay readable. */
const URL_KEYS: Record<ParamKey, string> = {
  temperature: 'tmp',
  pressure: 'prs',
  gravity: 'grv',
  viscosity: 'vis',
  turbulence: 'trb',
  tension: 'ten',
  density: 'den',
  reflectivity: 'ref',
  refraction: 'rfr',
  roughness: 'rgh',
  speed: 'spd',
};

/** Parse a slider value given as an integer percentage. Returns null for anything that isn't a finite number. */
export function parsePercent(raw: string | null): number | null {
  if (raw === null || raw.trim() === '' || raw.length > 6) return null;
  if (!/^-?\d+(\.\d+)?$/.test(raw.trim())) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return clamp(n / 100);
}

/**
 * Decode a laboratory configuration from URL search params.
 * Unknown materials fall back to the default; out-of-range values are clamped;
 * malformed values are ignored and keep the preset value.
 */
export function decodeLabState(search: URLSearchParams): LabState | null {
  const m = search.get('mat');
  const hasAny = m !== null || Object.values(URL_KEYS).some((k) => search.has(k));
  if (!hasAny) return null;
  const state = defaultLabState(isMaterialId(m) ? m : DEFAULT_MATERIAL);
  for (const key of PARAM_KEYS) {
    const v = parsePercent(search.get(URL_KEYS[key]));
    if (v !== null) state.params[key] = v;
  }
  return state;
}

export function encodeLabState(state: LabState): URLSearchParams {
  const out = new URLSearchParams();
  out.set('mat', state.material);
  for (const key of PARAM_KEYS) out.set(URL_KEYS[key], String(Math.round(clamp(state.params[key]) * 100)));
  return out;
}

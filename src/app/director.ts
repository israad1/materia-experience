/**
 * Scene director: a pure function from scroll metrics to render state.
 * Because nothing here integrates over time, every chapter is exactly
 * reversible: scrolling back produces the same frames in reverse.
 * (The GPU simulations then *chase* these targets, which adds inertia.)
 */
import { clamp, lerp, range, segment, smoothstep } from '../utilities/math';
import type { ShapeName } from '../graphics/particles/ParticlePass';
import { PRESETS, type MaterialOptics, type PhysicalParams } from '../lab/params';

export const CHAPTERS = ['genesis', 'crystallization', 'dissolution', 'liquid', 'laboratory', 'singularity'] as const;
export type ChapterId = (typeof CHAPTERS)[number];

export interface ChapterMetric {
  progress: number;
  coverage: number;
}

export interface Metrics {
  vw: number;
  vh: number;
  chapters: Record<ChapterId, ChapterMetric>;
}

export interface View {
  cx: number;
  cy: number;
  scale: number;
  camDist: number;
}

export interface SceneState {
  matter: {
    alpha: number;
    mode: 'story' | 'lab';
    view: View;
    morph: number;
    envTone: number;
    floor: number;
    /** Story-mode material (lab mode uses the lab store instead). */
    optics: MaterialOptics;
    params: PhysicalParams;
  };
  particles: {
    alpha: number;
    view: View;
    a: ShapeName;
    b: ShapeName;
    blend: number;
    attract: number;
    curl: number;
    swirl: number;
    damp: number;
    glow: number;
    /** Whether particles should follow the crystal's rotation (handoff from raymarcher). */
    lockRotation: number;
  };
  fluid: { alpha: number };
  background: [number, number, number];
  /** Warm light behind the singularity, 0..1. Changes slowly with scroll; never flashes. */
  flare: number;
  /** Order parameter displayed in the crystallization annotations. */
  order: number;
  active: ChapterId;
}

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

export const BACKGROUNDS: Record<ChapterId, [number, number, number]> = {
  genesis: hex('#D3D6DB'),
  crystallization: hex('#C3C8D0'),
  dissolution: hex('#08090B'),
  liquid: hex('#040506'),
  laboratory: hex('#121417'),
  singularity: hex('#08090B'),
};

/** Object scale so that a world-space width fits within a fraction of the viewport width. */
function fitScale(base: number, vw: number, vh: number, worldWidth: number, camDist: number, fraction: number): number {
  const maxScale = (fraction * vw * camDist) / (worldWidth * 1.75 * vh);
  return Math.min(base, maxScale);
}

export function heroView(vw: number, vh: number): View {
  const portrait = vw / vh < 0.9;
  const camDist = 4.6;
  return {
    cx: vw * 0.5,
    cy: vh * (portrait ? 0.47 : 0.5),
    scale: fitScale(0.76, vw, vh, 2.6, camDist, portrait ? 0.95 : 0.6),
    camDist,
  };
}

export function crystalView(vw: number, vh: number, p: number): View {
  const portrait = vw / vh < 0.9;
  const hero = heroView(vw, vh);
  const e = smoothstep(0, 0.9, p);
  const k = smoothstep(0, 0.35, p);
  return {
    cx: lerp(hero.cx, portrait ? vw * 0.5 : vw * 0.64, k),
    // On portrait screens the lattice sits in the upper half, above the copy.
    cy: lerp(hero.cy, portrait ? vh * 0.36 : vh * 0.5, k),
    scale: hero.scale * (portrait ? lerp(1, 0.72, k) : 1),
    camDist: lerp(4.6, 3.9, e),
  };
}

export function labView(vw: number, vh: number): View {
  const narrow = vw < 900;
  if (narrow) {
    const camDist = 4.6;
    return { cx: vw / 2, cy: vh * 0.3, scale: fitScale(0.4, vw, vh, 2.6, camDist, 0.66), camDist };
  }
  const panel = Math.min(440, vw * 0.36);
  return { cx: (vw - panel) / 2, cy: vh * 0.53, scale: 0.66, camDist: 4.6 };
}

const mixOptics = (a: MaterialOptics, b: MaterialOptics, t: number): MaterialOptics => ({
  base: [lerp(a.base[0], b.base[0], t), lerp(a.base[1], b.base[1], t), lerp(a.base[2], b.base[2], t)],
  metal: lerp(a.metal, b.metal, t),
  film: lerp(a.film, b.film, t),
  spikes: lerp(a.spikes, b.spikes, t),
  facet: 0,
  tint: [lerp(a.tint[0], b.tint[0], t), lerp(a.tint[1], b.tint[1], t), lerp(a.tint[2], b.tint[2], t)],
});

const DISSOLUTION_SHAPES: ShapeName[] = ['lattice', 'sphere', 'vortex', 'equation'];

export function direct(m: Metrics): SceneState {
  const { vw, vh, chapters: c } = m;

  // Background: coverage-weighted mix of chapter tones.
  let total = 0;
  const bg: [number, number, number] = [0, 0, 0];
  let active: ChapterId = 'genesis';
  let best = -1;
  for (const id of CHAPTERS) {
    const w = c[id].coverage;
    total += w;
    for (let i = 0; i < 3; i++) bg[i] += BACKGROUNDS[id][i] * w;
    if (w > best + 1e-6) {
      best = w;
      active = id;
    }
  }
  if (total > 0) for (let i = 0; i < 3; i++) bg[i] /= total;
  else bg.splice(0, 3, ...BACKGROUNDS.singularity);

  // --- Matter (raymarcher) ---
  const g = c.genesis;
  const cr = c.crystallization;
  const lab = c.laboratory;
  const storyCov = clamp(g.coverage + cr.coverage);
  const morph = smoothstep(0.08, 0.82, cr.progress);
  const story = PRESETS.mercury;
  const crystalLook: MaterialOptics = { base: [0.9, 0.93, 0.97], metal: 0.35, film: 0.18, spikes: 0, facet: 0, tint: [0.9, 0.95, 1] };
  const crystalT = smoothstep(0.3, 0.9, cr.progress);
  const params: PhysicalParams = {
    ...story.params,
    refraction: lerp(0, 0.4, crystalT),
    turbulence: lerp(0.28, 0.05, morph),
    roughness: lerp(0.05, 0.02, morph),
  };
  // Genesis → crystallization camera handoff, weighted by how much of each is on screen.
  const tCr = cr.coverage / Math.max(1e-4, g.coverage + cr.coverage);
  const hero = heroView(vw, vh);
  const crys = crystalView(vw, vh, cr.progress);
  const storyView: View = {
    cx: lerp(hero.cx, crys.cx, tCr),
    cy: lerp(hero.cy, crys.cy, tCr),
    scale: lerp(hero.scale, crys.scale, tCr),
    camDist: lerp(hero.camDist, crys.camDist, tCr),
  };
  const labMode = lab.coverage > 0.001 && lab.coverage >= storyCov;
  const matter: SceneState['matter'] = {
    alpha: labMode ? lab.coverage : storyCov,
    mode: labMode ? 'lab' : 'story',
    view: labMode ? labView(vw, vh) : storyView,
    morph: labMode ? 0 : morph,
    envTone: labMode ? 0.42 : lerp(1, 0.82, morph),
    floor: labMode ? 0 : 1 - morph * 0.6,
    optics: mixOptics(story.optics, crystalLook, crystalT),
    params,
  };

  // --- Particles ---
  const d = c.dissolution;
  const s = c.singularity;
  let particles: SceneState['particles'];
  const crystalEnd = crystalView(vw, vh, 1);
  if (s.coverage > d.coverage) {
    const p = s.progress;
    const camDist = lerp(6.2, 7.5, smoothstep(0.5, 0.85, p));
    const scale = fitScale(0.78, vw, vh, 5.8, camDist, 0.88);
    let a: ShapeName, b: ShapeName, blend: number;
    if (p < 0.34) { a = 'sphere'; b = 'point'; blend = smoothstep(0.02, 0.34, p); }
    else if (p < 0.5) { a = 'point'; b = 'burst'; blend = smoothstep(0.38, 0.5, p); }
    else { a = 'burst'; b = 'wordmark'; blend = smoothstep(0.5, 0.82, p); }
    const contracting = p < 0.4;
    particles = {
      alpha: clamp(s.coverage * 1.2),
      view: { cx: vw / 2, cy: vh * (vw / vh < 0.9 ? 0.42 : 0.44), scale, camDist },
      a, b, blend,
      attract: contracting ? lerp(5, 14, smoothstep(0.1, 0.34, p)) : p < 0.5 ? 9 : 11,
      curl: contracting ? lerp(0.8, 0.1, smoothstep(0, 0.34, p)) : p < 0.82 ? 0.5 : 0.06,
      swirl: contracting ? smoothstep(0.05, 0.3, p) * 1.6 : 0,
      damp: p > 0.5 ? 0.86 : 0.92,
      glow: smoothstep(0.26, 0.42, p) - smoothstep(0.46, 0.66, p),
      lockRotation: 0,
    };
  } else {
    const p = range(d.progress, 0.04, 0.94);
    const seg = segment(p, DISSOLUTION_SHAPES.length, 0.3);
    const a = DISSOLUTION_SHAPES[seg.a];
    const b = DISSOLUTION_SHAPES[seg.b];
    const turbulence = Math.sin(Math.PI * seg.t);
    const camDist = lerp(crystalEnd.camDist, 6.4, smoothstep(0, 0.25, d.progress));
    const portrait = vw / vh < 0.9;
    const wide: View = { cx: vw * 0.5, cy: vh * (portrait ? 0.5 : 0.52), scale: fitScale(0.78, vw, vh, 4.4, 6.4, 0.86), camDist };
    const t0 = smoothstep(0, 0.25, d.progress);
    particles = {
      alpha: clamp(d.coverage * 1.15),
      view: {
        cx: lerp(crystalEnd.cx, wide.cx, t0),
        cy: lerp(crystalEnd.cy, wide.cy, t0),
        scale: lerp(crystalEnd.scale, wide.scale, t0),
        camDist,
      },
      a, b, blend: seg.t,
      attract: d.progress < 0.02 ? 30 : 4.5 + (1 - turbulence) * 2,
      // Turbulence peaks mid-transition and dies away once the final word has formed so it stays legible.
      curl: d.progress < 0.02 ? 0 : (0.3 + turbulence * 2.2) * (1 - smoothstep(0.88, 0.97, p)),
      swirl: (a === 'vortex' ? 1 - seg.t : 0) + (b === 'vortex' ? seg.t : 0),
      damp: 0.92,
      glow: 0,
      lockRotation: 1 - smoothstep(0.02, 0.2, d.progress),
    };
  }

  return {
    matter,
    particles,
    fluid: { alpha: c.liquid.coverage },
    background: bg,
    flare: s.coverage > 0.5 ? particles.glow : 0,
    order: morph,
    active,
  };
}

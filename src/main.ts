import './styles/main.css';
import { CHAPTERS, crystalView, direct, type ChapterId, type Metrics, type SceneState } from './app/director';
import { createStore } from './app/store';
import { ScrollModel } from './animation/scroll';
import { Backdrop, Kinetic, indexLetters, splitHeading } from './animation/typography';
import { Chrome } from './ui/chrome';
import { mountLab } from './ui/lab';
import { installLens } from './ui/lens';
import type { StudyPanel } from './study/panel';
import { clamp, range } from './utilities/math';
import { isSoftwareRenderer } from './performance/quality';
import type { Engine, FrameInfo } from './graphics/renderer/Engine';

const root = document.documentElement;
const systemReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = createStore(systemReduced);
root.dataset.motion = store.get().motion;
root.dataset.gfx = 'pending';

// ---- Static layer: everything here works without WebGL. ----
document.querySelectorAll<HTMLElement>('[data-split]').forEach(splitHeading);
indexLetters(document);
const chrome = new Chrome(store);
const scroll = new ScrollModel();
const kinetic = new Kinetic();
const genesisStage = document.querySelector<HTMLElement>('#genesis .stage')!;
const backdrop = new Backdrop(genesisStage.querySelector('.hero-word--back')!, genesisStage);
installLens();

let engine: Engine | null = null;
let lastInfo: FrameInfo | null = null;
const labSection = document.getElementById('laboratory')!;
const canvas = document.getElementById('gl') as HTMLCanvasElement;
const flareHome = document.querySelector('.flare')!;

mountLab(document.querySelector<HTMLElement>('[data-lab-panel]')!, store, {
  zoom: (f) => engine?.zoomBy(f),
  resetView: () => engine?.resetLabView(),
  fullscreenChange: (active) => {
    if (active) labSection.prepend(canvas);
    else document.body.insertBefore(canvas, flareHome);
    window.dispatchEvent(new Event('resize'));
  },
});

// Settle deep links once fonts have fixed the layout. WebKit can drop or cut short
// the native hash jump when section heights change after first paint. Scrolling
// stays instant (html[data-anchoring]) until this is done.
{
  const target = document.getElementById(location.hash.slice(1));
  let touched = false;
  const onInput = () => { touched = true; };
  const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
  inputs.forEach((t) => window.addEventListener(t, onInput, { once: true, passive: true }));
  document.fonts.ready.then(() => requestAnimationFrame(() => {
    if (target && (CHAPTERS as readonly string[]).includes(target.id) && !touched
      && Math.abs(target.getBoundingClientRect().top) > 2) target.scrollIntoView({ block: 'start' });
    inputs.forEach((t) => window.removeEventListener(t, onInput));
    delete root.dataset.anchoring;
  }));
}

// Study mode loads on demand: only when opened, linked with ?study, or left open last visit.
let study: StudyPanel | null = null;
const loadStudy = (openOnMount: boolean) =>
  import('./study/panel').then(({ mountStudy }) => {
    study ??= mountStudy(store, {
      chapter: chrome.activeChapter ?? undefined,
      openOnMount,
      loadMaterial: (id) => {
        document.getElementById(`mat-${id}`)?.click();
        if (chrome.activeChapter !== 'laboratory') labSection.scrollIntoView({ behavior: store.get().motion === 'full' ? 'smooth' : 'auto' });
      },
    });
  });
const studyWanted = (() => {
  if (new URLSearchParams(location.search).has('study')) return true;
  try {
    return /"open":true/.test(localStorage.getItem('materia:study:v1') ?? '');
  } catch {
    return false;
  }
})();
if (studyWanted) void loadStudy(false);
else document.getElementById('study-toggle')!.addEventListener('click', () => void loadStudy(true), { once: true });

chrome.onRestart = () => {
  window.scrollTo({ top: 0, behavior: store.get().motion === 'full' ? 'smooth' : 'auto' });
  engine?.resetLabView();
};
chrome.onQualityChange = () => {
  if (engine) engine.applyQualityPreference();
  // Choosing a tier explicitly opts in to rendering even on a software rasteriser.
  else if (store.get().gfx === 'static' && store.get().quality !== 'auto') boot().catch((e) => fallback(String(e)));
};
chrome.statsProvider = () => {
  const s = store.get();
  const st = engine?.stats;
  return {
    renderer: s.gfx === 'static' ? `Static composition: ${s.renderer}` : s.renderer || 'Starting',
    tier: st ? `${st.tier}${s.quality === 'auto' ? ' (automatic)' : ''}` : 'None',
    detected: st?.detected ?? '',
    fps: st ? `${Math.round(st.fps)} fps` : '–',
    scale: st ? `${Math.round(st.scale * 100)}%` : '–',
    webgpu: 'gpu' in navigator ? 'Available in this browser (MATERIA uses WebGL 2)' : 'Not available in this browser',
  };
};

// ---- Per-frame DOM bindings (written only when values change) ----
const el = {
  sections: Object.fromEntries(CHAPTERS.map((id) => [id, document.getElementById(id)!])) as Record<ChapterId, HTMLElement>,
  crystalStage: document.querySelector<HTMLElement>('#crystallization .stage')!,
  order: document.querySelector<HTMLElement>('[data-readout="order"]')!,
  phase: document.querySelector<HTMLElement>('[data-readout="phase"]')!,
  orderBox: document.querySelector<HTMLElement>('.order')!,
  annos: Array.from(document.querySelectorAll<HTMLElement>('.anno')),
  seq: Array.from(document.querySelectorAll<HTMLElement>('.sequence li')),
  surface: document.querySelector<HTMLElement>('[data-readout="surface"]')!,
  particles: document.querySelector<HTMLElement>('[data-readout="particles"]')!,
  fluid: document.querySelector<HTMLElement>('[data-readout="fluid"]')!,
  singIntro: document.querySelector<HTMLElement>('.singularity__intro')!,
};
const written = new WeakMap<HTMLElement, Map<string, string>>();
function write(target: HTMLElement, prop: string, value: string): void {
  let cache = written.get(target);
  if (!cache) written.set(target, (cache = new Map()));
  if (cache.get(prop) === value) return;
  cache.set(prop, value);
  if (prop === 'text') target.textContent = value;
  else target.style.setProperty(prop, value);
}

function phaseName(order: number): string {
  if (order < 0.04) return 'Liquid';
  if (order < 0.45) return 'Nucleating';
  if (order < 0.96) return 'Growing';
  return 'Solid';
}

let lastText = 0;
function updateDom(m: Metrics, s: SceneState, now: number, dt: number): void {
  const [r, g, b] = s.background;
  write(root, '--bg', `${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)}`);
  write(root, '--flare', s.flare.toFixed(3));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const doc = document.documentElement.scrollHeight - m.vh;
  chrome.update(s.active, doc > 0 ? clamp(window.scrollY / doc) : 0, lum, dt);
  study?.setChapter(s.active);
  kinetic.update(scroll.velocity, dt, store.get().motion === 'full');
  backdrop.update(scroll.stageTop('genesis'));

  const c = m.chapters;
  write(el.sections.genesis, '--scrolled', range(c.genesis.progress, 0, 0.3).toFixed(3));
  for (const id of ['crystallization', 'dissolution', 'liquid'] as const) {
    write(el.sections[id], '--reveal', clamp(c[id].coverage * 1.25).toFixed(3));
  }
  write(el.sections.singularity, '--reveal', range(c.singularity.progress, 0.78, 0.95).toFixed(3));
  write(el.singIntro, '--reveal-out', range(c.singularity.progress, 0.12, 0.3).toFixed(3));

  // Crystallization instrument + annotations pinned around the object.
  if (c.crystallization.coverage > 0) {
    const v = crystalView(m.vw, m.vh, c.crystallization.progress);
    const radius = (1.35 * 1.75 * m.vh * v.scale) / v.camDist;
    write(el.crystalStage, '--ocx', v.cx.toFixed(1));
    write(el.crystalStage, '--ocy', v.cy.toFixed(1));
    write(el.crystalStage, '--or', radius.toFixed(1));
    write(el.orderBox, '--order', s.order.toFixed(3));
    write(el.order, 'text', s.order.toFixed(2));
    write(el.phase, 'text', phaseName(s.order));
    el.annos.forEach((a) => a.classList.toggle('is-on', s.order >= Number(a.dataset.anno)));
  }

  if (c.dissolution.coverage > 0) {
    const p = s.particles;
    const shape = p.blend > 0.5 ? p.b : p.a;
    el.seq.forEach((li) => li.classList.toggle('is-active', li.dataset.shape === shape));
  }

  if (now - lastText > 120 && lastInfo) {
    lastText = now;
    if (c.genesis.coverage > 0) write(el.surface, 'text', (lastInfo.surfaceEnergy * 10).toFixed(3));
    if (c.liquid.coverage > 0) write(el.fluid, 'text', lastInfo.fluidEnergy.toFixed(2));
    write(el.particles, 'text', lastInfo.particles.toLocaleString('en-US'));
    chrome.updateStats();
  }
}

// ---- The single clock ----
let raf = 0;
let last = performance.now();
function tick(now: number): void {
  raf = requestAnimationFrame(tick);
  const rawMs = now - last;
  last = now;
  const dt = Math.min(rawMs / 1000, 0.1);
  let m = scroll.metrics(now);
  if (document.fullscreenElement === labSection) {
    // In fullscreen only the laboratory exists.
    const chapters = { ...m.chapters };
    for (const id of CHAPTERS) chapters[id] = { progress: 0, coverage: id === 'laboratory' ? 1 : 0 };
    m = { ...m, vw: window.innerWidth, vh: window.innerHeight, chapters };
  }
  const s = direct(m);
  updateDom(m, s, now, dt);
  engine?.frame(now, rawMs, m, s);
}
function start(): void {
  cancelAnimationFrame(raf);
  last = performance.now();
  raf = requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelAnimationFrame(raf);
  else start();
});
window.addEventListener('resize', () => scroll.measure());
window.addEventListener('load', () => scroll.measure());
start();

// ---- Graphics: loaded after first paint, in its own chunk ----
const labPanel = document.querySelector<HTMLElement>('[data-lab-panel]')!;
function fallback(reason: string): void {
  root.dataset.gfx = 'static';
  // The lab can't run without graphics: take it out of the tab order and the accessibility tree too.
  labPanel.inert = true;
  root.dataset.gfxWhy = reason === 'software rendering only' ? 'software' : 'webgl';
  store.set({ gfx: 'static', renderer: reason });
  console.info(`[materia] static fallback: ${reason}`);
}

async function boot(): Promise<void> {
  const [{ Engine, probeCapabilities }] = await Promise.all([import('./graphics/renderer/Engine')]);
  const caps = probeCapabilities();
  if (!caps.webgl2) return fallback('WebGL 2 unavailable');
  if (!caps.floatTargets) return fallback('float render targets unavailable');
  // A full-screen raymarcher on a CPU rasteriser runs at a few frames per second and starves input.
  // Visitors without hardware acceleration get the static composition unless they explicitly pick a tier.
  if ((caps.softwareOnly || isSoftwareRenderer(caps.gpu)) && store.get().quality === 'auto') return fallback('software rendering only');
  try {
    engine = new Engine(canvas, store, caps);
  } catch (err) {
    return fallback(err instanceof Error ? err.message : String(err));
  }
  engine.onFrame = (info) => (lastInfo = info);
  engine.onContextLost = () => (root.dataset.gfx = 'static');
  engine.onContextRestored = () => (root.dataset.gfx = 'webgl2');
  document.querySelectorAll<HTMLElement>('[data-matter-stage]').forEach((s) => engine!.attachMatterStage(s));
  engine.onReady = () => {
    root.dataset.gfx = 'webgl2';
    labPanel.inert = false;
  };
  // Read-only diagnostics for performance measurement and automated tests.
  Object.defineProperty(window, '__materia', { value: { stats: () => engine?.stats ?? null }, configurable: true });
  document.fonts.ready.then(() => {
    engine?.fontsReady();
    scroll.measure();
  });
}

// Start graphics after the page has loaded and the main thread is idle, so text and controls are interactive first.
const idle = (cb: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(cb, { timeout: 1200 }) : setTimeout(cb, 1));
const startGraphics = () => idle(() => boot().catch((e) => fallback(String(e))));
if (document.readyState === 'complete') startGraphics();
else window.addEventListener('load', startGraphics, { once: true });

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cancelAnimationFrame(raf);
    engine?.dispose();
    backdrop.dispose();
    scroll.dispose();
  });
}

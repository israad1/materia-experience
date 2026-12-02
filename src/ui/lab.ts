import type { Store } from '../app/store';
import { MATERIAL_IDS, PARAM_SPECS, PRESETS, decodeLabState, defaultLabState, encodeLabState, type LabState, type ParamKey } from '../lab/params';

export interface LabHooks {
  zoom(f: number): void;
  resetView(): void;
  /** Move the canvas into/out of the lab while fullscreen so it stays visible. */
  fullscreenChange(active: boolean): void;
}

/** Plain-language description of the current material for screen readers. */
export function describeLab(s: LabState): string {
  const p = s.params;
  const level = (v: number) => (v < 0.2 ? 'very low' : v < 0.4 ? 'low' : v < 0.6 ? 'moderate' : v < 0.8 ? 'high' : 'very high');
  const parts = [`${PRESETS[s.material].name}.`, `Temperature ${level(p.temperature)}${p.temperature > 0.5 ? ', glowing' : ''}.`];
  parts.push(`Gravity ${level(p.gravity)}, viscosity ${level(p.viscosity)}, turbulence ${level(p.turbulence)}.`);
  if (p.refraction > 0.3) parts.push('Light passes through and bends.');
  if (PRESETS[s.material].optics.spikes > 0) parts.push('The surface forms spikes along magnetic field lines.');
  return parts.join(' ');
}

export function mountLab(root: HTMLElement, store: Store, hooks: LabHooks): () => void {
  const matList = root.querySelector<HTMLElement>('[data-materials]')!;
  const note = root.querySelector<HTMLElement>('[data-material-note]')!;
  const paramsEl = root.querySelector<HTMLElement>('[data-params]')!;
  const status = root.querySelector<HTMLElement>('[data-lab-status]')!;
  const describe = document.querySelector<HTMLElement>('[data-lab-description]');
  const runBtn = root.querySelector<HTMLButtonElement>('[data-lab="run"]')!;
  const fsBtn = root.querySelector<HTMLButtonElement>('[data-lab="fullscreen"]')!;
  const section = document.getElementById('laboratory')!;
  const cleanup: (() => void)[] = [];

  // URL-shared configuration takes precedence over the default.
  const shared = decodeLabState(new URLSearchParams(location.search));
  if (shared) store.set({ lab: shared });

  for (const id of MATERIAL_IDS) {
    const preset = PRESETS[id];
    const wrap = document.createElement('div');
    wrap.className = 'material';
    wrap.innerHTML = `<input type="radio" name="material" id="mat-${id}" value="${id}"><label for="mat-${id}"><span class="swatch swatch--${id}" aria-hidden="true"></span>${preset.name}</label>`;
    matList.append(wrap);
  }

  const sliders = new Map<ParamKey, { input: HTMLInputElement; out: HTMLOutputElement }>();
  for (const spec of PARAM_SPECS) {
    const row = document.createElement('div');
    row.className = 'param';
    const id = `param-${spec.key}`;
    row.innerHTML = `<label for="${id}">${spec.label}</label><output for="${id}" id="${id}-out"></output>
      <input type="range" id="${id}" data-key="${spec.key}" min="0" max="100" step="1" aria-describedby="${id}-desc">
      <span class="sr-only" id="${id}-desc">${spec.effect}</span>`;
    paramsEl.append(row);
    sliders.set(spec.key, { input: row.querySelector('input')!, out: row.querySelector('output')! });
  }

  let statusTimer = 0;
  const say = (msg: string) => {
    status.textContent = msg;
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => (status.textContent = ''), 4000);
  };

  const render = () => {
    const { lab, labRunning } = store.get();
    (root.querySelector<HTMLInputElement>(`#mat-${lab.material}`)!).checked = true;
    note.textContent = PRESETS[lab.material].note;
    for (const [key, { input, out }] of sliders) {
      const v = Math.round(lab.params[key] * 100);
      if (document.activeElement !== input || input.value !== String(v)) input.value = String(v);
      input.style.setProperty('--fill', `${v}%`);
      out.value = (v / 100).toFixed(2);
      input.setAttribute('aria-valuetext', `${(v / 100).toFixed(2)} of 1`);
    }
    runBtn.textContent = labRunning ? 'Pause simulation' : 'Resume simulation';
    runBtn.setAttribute('aria-pressed', String(!labRunning));
    if (describe) describe.textContent = describeLab(lab);
  };

  const writeUrl = (lab: LabState) => {
    // Keep the URL shareable without adding history entries on every slider tick.
    const url = new URL(location.href);
    const enc = encodeLabState(lab);
    for (const [k] of new URLSearchParams(url.search)) url.searchParams.delete(k);
    enc.forEach((v, k) => url.searchParams.set(k, v));
    url.hash = 'laboratory';
    history.replaceState(null, '', url);
  };

  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'material') {
      const lab = defaultLabState(t.value as LabState['material']);
      store.set({ lab });
      writeUrl(lab);
      say(`${PRESETS[lab.material].name} loaded with its default conditions.`);
    }
  });
  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    const key = t.dataset.key as ParamKey | undefined;
    if (!key) return;
    const lab = store.get().lab;
    const next = { ...lab, params: { ...lab.params, [key]: Number(t.value) / 100 } };
    store.set({ lab: next });
  });
  // Commit to the URL when a drag finishes, not on every tick.
  root.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).dataset.key) writeUrl(store.get().lab);
  });
  root.addEventListener('submit', (e) => e.preventDefault());

  root.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-lab]');
    if (!btn) return;
    switch (btn.dataset.lab) {
      case 'run':
        store.set({ labRunning: !store.get().labRunning });
        say(store.get().labRunning ? 'Simulation resumed.' : 'Simulation paused.');
        break;
      case 'reset': {
        const lab = defaultLabState(store.get().lab.material);
        store.set({ lab, labRunning: true });
        hooks.resetView();
        writeUrl(lab);
        say(`${PRESETS[lab.material].name} reset to its default conditions.`);
        break;
      }
      case 'share': {
        writeUrl(store.get().lab);
        try {
          await navigator.clipboard.writeText(location.href);
          say('Link copied. It opens the laboratory with these exact settings.');
        } catch {
          say('Copy isn’t available here. The address bar now holds the link to these settings.');
        }
        break;
      }
      case 'fullscreen':
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (section.requestFullscreen) {
          try {
            await section.requestFullscreen({ navigationUI: 'hide' });
          } catch {
            say('Fullscreen was blocked by the browser.');
          }
        }
        break;
    }
  });
  if (!document.fullscreenEnabled) {
    fsBtn.hidden = true;
  }
  const onFs = () => {
    const active = document.fullscreenElement === section;
    fsBtn.textContent = active ? 'Exit fullscreen' : 'Enter fullscreen';
    hooks.fullscreenChange(active);
  };
  document.addEventListener('fullscreenchange', onFs);
  cleanup.push(() => document.removeEventListener('fullscreenchange', onFs));

  section.querySelectorAll<HTMLButtonElement>('[data-lab="zoom-in"], [data-lab="zoom-out"]').forEach((b) =>
    b.addEventListener('click', () => hooks.zoom(b.dataset.lab === 'zoom-in' ? 1 / 1.15 : 1.15)),
  );
  // Zoom with the wheel only while fullscreen, so ordinary scrolling is never hijacked.
  const wheel = (e: WheelEvent) => {
    if (document.fullscreenElement !== section) return;
    e.preventDefault();
    hooks.zoom(e.deltaY > 0 ? 1.06 : 1 / 1.06);
  };
  section.addEventListener('wheel', wheel, { passive: false });
  cleanup.push(() => section.removeEventListener('wheel', wheel));

  cleanup.push(store.subscribe((s, prev) => {
    if (s.lab !== prev.lab || s.labRunning !== prev.labRunning) render();
  }));
  render();
  return () => cleanup.forEach((f) => f());
}

/**
 * Interactive Study tools. Each returns a self-contained element built from native
 * controls (range, radio, button) so they work with keyboard and screen readers,
 * plus an SVG figure. Every figure has a text equivalent in an aria-live readout.
 */
import { MATERIAL_IDS, type MaterialId } from '../lab/params';
import { MATERIAL_FACTS } from './content';
import { logInv, logLerp, mass, pressure, pressureTick, sci, sig, temperature, toC } from './format';
import {
  FLUIDS,
  METALS,
  SUBSTANCES,
  UNIT_CELLS,
  WATER_HEATING,
  cellDensity,
  heatingCurve,
  heatingTotal,
  massEnergy,
  phaseAt,
  onBoundary,
  regime,
  reynolds,
  sampleBoundary,
  type Boundary,
  type CellId,
  type Phase,
  type Substance,
} from './science';

const SVG = 'http://www.w3.org/2000/svg';
let uid = 0;

type Attrs = Record<string, string | number | boolean | undefined>;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...kids);
  return el;
}
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false) el.setAttribute(k, String(v));
  el.append(...kids);
  return el;
}

/** A labelled range input with a live value, returning the input. */
function slider(label: string, min: number, max: number, step: number, value: number, valueText: (v: number) => string) {
  const id = `st-${++uid}`;
  const out = h('output', { for: id, class: 'study-slider__value' });
  const input = h('input', { type: 'range', id, min, max, step, value });
  const sync = () => {
    const t = valueText(Number(input.value));
    out.textContent = t;
    input.setAttribute('aria-valuetext', t);
  };
  input.addEventListener('input', sync);
  sync();
  const wrap = h('div', { class: 'study-slider' }, h('label', { for: id }, label), out, input);
  return { wrap, input, sync };
}

/** A radio group rendered as a segmented control. */
function segmented<T extends string>(legend: string, options: [T, string][], value: T, onChange: (v: T) => void) {
  const name = `seg-${++uid}`;
  const fs = h('fieldset', { class: 'study-seg' }, h('legend', {}, legend));
  for (const [v, label] of options) {
    const id = `${name}-${v}`;
    const input = h('input', { type: 'radio', name, id, value: v, checked: v === value });
    input.addEventListener('change', () => input.checked && onChange(v));
    fs.append(h('span', { class: 'study-seg__item' }, input, h('label', { for: id }, label)));
  }
  return fs;
}

function readout(): HTMLParagraphElement {
  return h('p', { class: 'study-readout', 'aria-live': 'polite' });
}

function figure(title: string, ...kids: Node[]) {
  return h('figure', { class: 'study-fig' }, ...kids, h('figcaption', {}, title));
}

/** Hover tooltip positioned inside a figure wrapper. */
function tooltip(host: HTMLElement) {
  const tip = h('div', { class: 'study-tip', role: 'presentation', hidden: true });
  host.append(tip);
  return {
    show(x: number, y: number, text: string) {
      tip.textContent = text;
      tip.hidden = false;
      const w = host.clientWidth;
      tip.style.left = `${Math.min(Math.max(x, 60), w - 60)}px`;
      tip.style.top = `${y}px`;
    },
    hide() {
      tip.hidden = true;
    },
  };
}

// ---------------------------------------------------------------------------
// Phase diagram
// ---------------------------------------------------------------------------

const PHASE_COLOR: Record<Phase, string> = { solid: '#338ced', liquid: '#00a888', gas: '#d28e05', supercritical: '#9887ef' };
const PHASE_WORD: Record<Phase, string> = { solid: 'a solid', liquid: 'a liquid', gas: 'a gas', supercritical: 'a supercritical fluid' };

interface Preset {
  label: string;
  T: number;
  p: number;
}
const PHASE_PRESETS: Record<Substance['id'], Preset[]> = {
  water: [
    { label: 'Room conditions', T: 298.15, p: 101_325 },
    { label: 'Top of Everest', T: 343.15, p: 33_700 },
    { label: 'Triple point', T: 273.16, p: 611.657 },
    { label: 'Critical point', T: 647.096, p: 22.064e6 },
  ],
  co2: [
    { label: 'Dry ice on a table', T: 194.686, p: 101_325 },
    { label: 'Inside an extinguisher', T: 293.15, p: 5.73e6 },
    { label: 'Triple point', T: 216.592, p: 0.51795e6 },
    { label: 'Critical point', T: 304.1282, p: 7.3773e6 },
  ],
};

const regionCache = new Map<string, string>();
function regionImage(sub: Substance): string {
  const hit = regionCache.get(sub.id);
  if (hit) return hit;
  const W = 200;
  const H = 150;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(W, H);
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const cols = Object.fromEntries(Object.entries(PHASE_COLOR).map(([k, v]) => [k, rgb(v)])) as Record<Phase, number[]>;
  for (let y = 0; y < H; y++) {
    const p = logLerp(1 - (y + 0.5) / H, sub.range.p[0], sub.range.p[1]);
    for (let x = 0; x < W; x++) {
      const T = sub.range.T[0] + ((x + 0.5) / W) * (sub.range.T[1] - sub.range.T[0]);
      const [r, g, b] = cols[phaseAt(sub, T, p)];
      const i = (y * W + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 46; // ~18% wash
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = c.toDataURL();
  regionCache.set(sub.id, url);
  return url;
}

export function phaseTool(initial: Substance['id'] = 'water'): HTMLElement {
  const root = h('div', { class: 'study-tool', 'data-tool': 'phase' });
  const W = 320;
  const H = 236;
  const m = { l: 52, r: 10, t: 10, b: 32 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;
  let sub = SUBSTANCES[initial];
  let T = 298.15;
  let p = 101_325;

  const x = (TK: number) => m.l + ((TK - sub.range.T[0]) / (sub.range.T[1] - sub.range.T[0])) * pw;
  const y = (pp: number) => m.t + (1 - logInv(pp, sub.range.p[0], sub.range.p[1])) * ph;
  const fromX = (px: number) => sub.range.T[0] + ((px - m.l) / pw) * (sub.range.T[1] - sub.range.T[0]);
  const fromY = (py: number) => logLerp(1 - (py - m.t) / ph, sub.range.p[0], sub.range.p[1]);

  const titleId = `pd-title-${++uid}`;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'study-svg', role: 'img', 'aria-labelledby': titleId });
  const title = s('title', { id: titleId });
  const layer = s('g');
  const marker = s('g', { class: 'pd-marker' });
  const ghost = s('g', { class: 'pd-ghost', visibility: 'hidden' });
  svg.append(title, layer, ghost, marker);
  const wrap = h('div', { class: 'study-fig__plot' }, svg);
  const tip = tooltip(wrap);
  const out = readout();

  const tSlider = slider('Temperature', 0, 1000, 1, 0, () => temperature(T));
  const pSlider = slider('Pressure', 0, 1000, 1, 0, () => pressure(p));
  const presetRow = h('div', { class: 'study-chips', role: 'group', 'aria-label': 'Jump to conditions' });
  const table = h('table', { class: 'study-table' });

  const draw = () => {
    title.textContent = `Phase diagram of ${sub.name.toLowerCase()}: temperature against pressure on a logarithmic scale.`;
    layer.replaceChildren();
    layer.append(s('image', { href: regionImage(sub), x: m.l, y: m.t, width: pw, height: ph, preserveAspectRatio: 'none' }));
    // Grid and axes
    const decades: number[] = [];
    for (let e = Math.ceil(Math.log10(sub.range.p[0])); 10 ** e <= sub.range.p[1]; e++) decades.push(10 ** e);
    const pTicks = decades.filter((_, i) => i % (decades.length > 6 ? 2 : 1) === 0);
    for (const pp of pTicks) {
      layer.append(
        s('line', { x1: m.l, x2: m.l + pw, y1: y(pp), y2: y(pp), class: 'grid' }),
        s('text', { x: m.l - 6, y: y(pp) + 3, class: 'tick', 'text-anchor': 'end' }, pressureTick(pp)),
      );
    }
    const c0 = toC(sub.range.T[0]);
    const c1 = toC(sub.range.T[1]);
    const step = c1 - c0 > 300 ? 100 : 50;
    for (let c = Math.ceil(c0 / step) * step; c <= c1; c += step) {
      const px = x(c + 273.15);
      layer.append(
        s('line', { x1: px, x2: px, y1: m.t, y2: m.t + ph, class: 'grid' }),
        s('text', { x: px, y: m.t + ph + 13, class: 'tick', 'text-anchor': 'middle' }, `${c}`.replace('-', '−')),
      );
    }
    layer.append(
      s('text', { x: m.l + pw / 2, y: H - 3, class: 'axis-label', 'text-anchor': 'middle' }, 'Temperature (°C)'),
      s('rect', { x: m.l, y: m.t, width: pw, height: ph, class: 'frame' }),
    );
    // Boundaries
    for (const b of ['sublimation', 'melting', 'vaporization'] as Boundary[]) {
      const pts = sampleBoundary(sub, b, 120).filter((q) => q.p <= sub.range.p[1] && q.p >= sub.range.p[0]);
      if (pts.length < 2) continue;
      layer.append(s('polyline', { points: pts.map((q) => `${x(q.T).toFixed(1)},${y(q.p).toFixed(1)}`).join(' '), class: 'boundary' }));
    }
    // Region labels, placed only where the model agrees.
    const spots: Record<Substance['id'], [Phase, number, number][]> = {
      water: [['solid', 215, 3e5], ['liquid', 400, 4e6], ['gas', 540, 30], ['supercritical', 735, 8e7]],
      co2: [['solid', 172, 3e6], ['liquid', 250, 2e7], ['gas', 300, 3e3], ['supercritical', 328, 4e7]],
    };
    for (const [ph0, TT, pp] of spots[sub.id]) {
      if (phaseAt(sub, TT, pp) !== ph0) continue;
      // The supercritical corner is narrow: pin its label to the right edge.
      const edge = ph0 === 'supercritical';
      layer.append(s('text', { x: edge ? m.l + pw - 4 : x(TT), y: y(pp), class: 'region-label', 'text-anchor': edge ? 'end' : 'middle' }, ph0[0].toUpperCase() + ph0.slice(1)));
    }
    // Special points
    // Triple point: label below-right, where no curve runs. Critical point: above-left, where the boiling line has ended.
    for (const [pt, label, dx, dy] of [[sub.triple, 'Triple point', 7, 13], [sub.critical, 'Critical point', -7, -7]] as const) {
      layer.append(
        s('circle', { cx: x(pt.T), cy: y(pt.p), r: 3.5, class: 'special' }),
        s('text', { x: x(pt.T) + dx, y: y(pt.p) + dy, class: 'tick strong', 'text-anchor': dx > 0 ? 'start' : 'end' }, label),
      );
    }
    // Reference table: the text equivalent of the figure's key points.
    const rows: [string, string, string][] = [
      ['Triple point', temperature(sub.triple.T), pressure(sub.triple.p)],
      ['Critical point', temperature(sub.critical.T), pressure(sub.critical.p)],
    ];
    table.replaceChildren(
      h('caption', {}, `Key points for ${sub.name.toLowerCase()}`),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Point'), h('th', { scope: 'col' }, 'Temperature'), h('th', { scope: 'col' }, 'Pressure'))),
      h('tbody', {}, ...rows.map(([a, b, c]) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b), h('td', {}, c)))),
    );
    presetRow.replaceChildren(
      ...PHASE_PRESETS[sub.id].map((pr) => {
        const b = h('button', { type: 'button', class: 'study-chip' }, pr.label);
        b.addEventListener('click', () => set(pr.T, pr.p, `${pr.label}: `));
        return b;
      }),
    );
  };

  const set = (TK: number, pp: number, prefix = '') => {
    T = Math.min(Math.max(TK, sub.range.T[0]), sub.range.T[1]);
    p = Math.min(Math.max(pp, sub.range.p[0]), sub.range.p[1]);
    tSlider.input.value = String(Math.round(((T - sub.range.T[0]) / (sub.range.T[1] - sub.range.T[0])) * 1000));
    pSlider.input.value = String(Math.round(logInv(p, sub.range.p[0], sub.range.p[1]) * 1000));
    tSlider.sync();
    pSlider.sync();
    const phase = phaseAt(sub, T, p);
    marker.replaceChildren(
      s('line', { x1: m.l, x2: x(T), y1: y(p), y2: y(p), class: 'crosshair' }),
      s('line', { x1: x(T), x2: x(T), y1: y(p), y2: m.t + ph, class: 'crosshair' }),
      s('circle', { cx: x(T), cy: y(p), r: 6, class: 'marker' }),
    );
    const where = onBoundary(sub, T, p);
    const state =
      where === 'triple'
        ? 'at its triple point: solid, liquid and gas coexist'
        : where === 'critical'
          ? 'at its critical point, where liquid and gas stop being different'
          : where === 'sublimation'
            ? 'on the sublimation line: solid and gas coexist'
            : where === 'melting'
              ? 'on the melting line: solid and liquid coexist'
              : where === 'vaporization'
                ? 'on the boiling line: liquid and gas coexist'
                : PHASE_WORD[phase];
    out.dataset.phase = where ?? phase;
    out.textContent = `${prefix}At ${temperature(T)} and ${pressure(p)}, ${sub.name.toLowerCase()} is ${state}.`;
  };

  tSlider.input.addEventListener('input', () => set(sub.range.T[0] + (Number(tSlider.input.value) / 1000) * (sub.range.T[1] - sub.range.T[0]), p));
  pSlider.input.addEventListener('input', () => set(T, logLerp(Number(pSlider.input.value) / 1000, sub.range.p[0], sub.range.p[1])));

  // Pointer: click or drag to place the marker; hover previews.
  const local = (e: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    return { px: ((e.clientX - r.left) / r.width) * W, py: ((e.clientY - r.top) / r.height) * H, cx: e.clientX - r.left, cy: e.clientY - r.top };
  };
  const inside = (px: number, py: number) => px >= m.l && px <= m.l + pw && py >= m.t && py <= m.t + ph;
  let dragging = false;
  svg.addEventListener('pointerdown', (e) => {
    const { px, py } = local(e);
    if (!inside(px, py)) return;
    dragging = true;
    svg.setPointerCapture(e.pointerId);
    set(fromX(px), fromY(py));
  });
  svg.addEventListener('pointermove', (e) => {
    const { px, py, cx, cy } = local(e);
    if (dragging) set(fromX(px), fromY(py));
    if (!inside(px, py)) {
      ghost.setAttribute('visibility', 'hidden');
      tip.hide();
      return;
    }
    const TT = fromX(px);
    const pp = fromY(py);
    ghost.setAttribute('visibility', 'visible');
    ghost.replaceChildren(s('line', { x1: px, x2: px, y1: m.t, y2: m.t + ph, class: 'ghost' }), s('line', { x1: m.l, x2: m.l + pw, y1: py, y2: py, class: 'ghost' }));
    tip.show(cx, cy - 14, `${toC(TT).toFixed(0).replace('-', '−')} °C, ${pressureTick(pp)}: ${phaseAt(sub, TT, pp)}`);
  });
  const end = () => (dragging = false);
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('pointerleave', () => {
    ghost.setAttribute('visibility', 'hidden');
    tip.hide();
  });

  const subSwitch = segmented<Substance['id']>('Substance', [['water', 'Water'], ['co2', 'Carbon dioxide']], sub.id, (v) => {
    sub = SUBSTANCES[v];
    draw();
    const first = PHASE_PRESETS[v][0];
    set(first.T, first.p);
  });

  const legend = h(
    'ul',
    { class: 'study-legend', 'aria-label': 'Legend' },
    ...(Object.keys(PHASE_COLOR) as Phase[]).map((k) => h('li', {}, h('span', { class: 'study-legend__swatch', style: `--c:${PHASE_COLOR[k]}` }), k[0].toUpperCase() + k.slice(1))),
  );

  root.append(
    h('h3', {}, 'Phase diagram explorer'),
    h('p', { class: 'study-hint' }, 'Click or drag on the diagram, use the sliders, or jump to a set of conditions. Pressure is on a log scale: each gridline is ten or a hundred times the one below.'),
    subSwitch,
    figure('Boundaries from IAPWS (water) and Span & Wagner (CO₂) reference equations. Water is shown for ice Ih only, up to 200 MPa.', wrap, legend),
    out,
    presetRow,
    tSlider.wrap,
    pSlider.wrap,
    h('details', { class: 'study-details' }, h('summary', {}, 'Show key points as a table'), table),
  );
  draw();
  set(PHASE_PRESETS[sub.id][0].T, PHASE_PRESETS[sub.id][0].p);
  return root;
}

// ---------------------------------------------------------------------------
// Unit cell explorer
// ---------------------------------------------------------------------------

export function unitCellTool(): HTMLElement {
  const root = h('div', { class: 'study-tool', 'data-tool': 'unit-cell' });
  let id: CellId = 'fcc';
  let trueSize = false;
  let turn = 32;
  const W = 260;
  const H = 230;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'study-svg study-svg--cell', role: 'img' });
  const title = s('title');
  const g = s('g');
  svg.append(title, g);
  const stats = h('dl', { class: 'study-stats' });
  const metals = h('table', { class: 'study-table' });

  const kind = (q: [number, number, number]) => {
    const half = q.filter((v) => v === 0.5).length;
    return half === 3 ? 'body' : half === 1 || half === 2 ? 'face' : 'corner';
  };

  const draw = () => {
    const c = UNIT_CELLS[id];
    title.textContent = `${c.name} unit cell${trueSize ? ', atoms drawn at true size so neighbours touch' : ''}.`;
    const yaw = (turn * Math.PI) / 180;
    const pitch = (24 * Math.PI) / 180;
    const S = 118;
    const proj = ([a, b, cc]: [number, number, number]) => {
      const X = a - 0.5;
      const Y = b - 0.5;
      const Z = cc - 0.5;
      const x1 = X * Math.cos(yaw) - Z * Math.sin(yaw);
      const z1 = X * Math.sin(yaw) + Z * Math.cos(yaw);
      const y1 = Y * Math.cos(pitch) - z1 * Math.sin(pitch);
      const z2 = Y * Math.sin(pitch) + z1 * Math.cos(pitch);
      return { x: W / 2 + x1 * S, y: H / 2 - y1 * S, z: z2 };
    };
    g.replaceChildren();
    const edges: [number, number][] = [];
    const v = (i: number): [number, number, number] => [i & 1, (i >> 1) & 1, (i >> 2) & 1];
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if ([0, 1, 2].filter((k) => v(i)[k] !== v(j)[k]).length === 1) edges.push([i, j]);
    for (const [i, j] of edges) {
      const a = proj(v(i));
      const b = proj(v(j));
      g.append(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: (a.z + b.z) / 2 < -0.05 ? 'cell-edge back' : 'cell-edge' }));
    }
    const rCell = trueSize ? 1 / c.aOverR : 0.085;
    const atoms = c.sites.map((q) => ({ ...proj(q), kind: kind(q) })).sort((a, b) => a.z - b.z);
    for (const a of atoms) g.append(s('circle', { cx: a.x, cy: a.y, r: rCell * S, class: `atom atom--${a.kind}${trueSize ? ' atom--true' : ''}` }));

    stats.replaceChildren(
      ...([
        ['Atoms per cell', String(c.atoms)],
        ['Neighbours per atom', String(c.coordination)],
        ['Space filled', `${(c.packing * 100).toFixed(1)}%`],
        ['Cell edge', `a = ${c.aOverR.toFixed(3)} r`],
      ] as const).map(([k, val]) => h('div', {}, h('dt', {}, k), h('dd', {}, val))),
    );
    const list = METALS.filter((mm) => mm.cell === id);
    metals.replaceChildren(
      h('caption', {}, 'Density predicted from the cell: ρ = nM ÷ (Nₐ a³)'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Metal'), h('th', { scope: 'col' }, 'a (Å)'), h('th', { scope: 'col' }, 'ρ (g/cm³)'))),
      h('tbody', {}, ...list.map((mm) => h('tr', {}, h('th', { scope: 'row' }, mm.name), h('td', {}, mm.a.toFixed(3)), h('td', {}, cellDensity(mm).toFixed(2))))),
    );
  };

  const sw = segmented<CellId>('Cell', [['sc', 'Simple'], ['bcc', 'Body-centred'], ['fcc', 'Face-centred']], id, (v) => {
    id = v;
    draw();
  });
  const sizeId = `cell-size-${++uid}`;
  const size = h('input', { type: 'checkbox', id: sizeId });
  size.addEventListener('change', () => {
    trueSize = size.checked;
    draw();
  });
  const rot = slider('Turn the cell', -45, 45, 1, turn, (v) => `${v}°`);
  rot.input.addEventListener('input', () => {
    turn = Number(rot.input.value);
    draw();
  });
  const legend = h(
    'ul',
    { class: 'study-legend', 'aria-label': 'Legend' },
    h('li', {}, h('span', { class: 'study-legend__swatch study-legend__swatch--corner' }), 'Corner (⅛ inside)'),
    h('li', {}, h('span', { class: 'study-legend__swatch study-legend__swatch--face' }), 'Face (½ inside)'),
    h('li', {}, h('span', { class: 'study-legend__swatch study-legend__swatch--body' }), 'Body (whole)'),
  );
  root.append(
    h('h3', {}, 'Unit cell explorer'),
    sw,
    figure('Corner atoms are shared by 8 cells and face atoms by 2, which is how a cell drawn with 14 atoms holds only 4.', h('div', { class: 'study-fig__plot' }, svg), legend),
    h('div', { class: 'study-check' }, size, h('label', { for: sizeId }, 'Draw atoms at true size (neighbours touch)')),
    rot.wrap,
    stats,
    metals,
  );
  draw();
  return root;
}

// ---------------------------------------------------------------------------
// Heating curve
// ---------------------------------------------------------------------------

export function heatingTool(): HTMLElement {
  const root = h('div', { class: 'study-tool', 'data-tool': 'heating' });
  const c = WATER_HEATING;
  const total = heatingTotal();
  const W = 320;
  const H = 200;
  const m = { l: 40, r: 10, t: 12, b: 30 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;
  const x = (q: number) => m.l + (q / total) * pw;
  const y = (T: number) => m.t + (1 - (T - c.start) / (c.end - c.start)) * ph;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'study-svg', role: 'img' }, s('title', {}, 'Heating curve: temperature of 1 g of water against heat added.'));
  for (const T of [-20, 0, 50, 100, 130]) {
    svg.append(s('line', { x1: m.l, x2: m.l + pw, y1: y(T), y2: y(T), class: 'grid' }), s('text', { x: m.l - 6, y: y(T) + 3, class: 'tick', 'text-anchor': 'end' }, `${T}`.replace('-', '−')));
  }
  for (let q = 500; q <= total; q += 500) {
    svg.append(s('text', { x: x(q), y: m.t + ph + 13, class: 'tick', 'text-anchor': 'middle' }, q.toLocaleString('en-GB')));
  }
  const q1 = c.cIce * -c.start;
  const q2 = q1 + c.Lf;
  const q3 = q2 + c.cWater * 100;
  const q4 = q3 + c.Lv;
  const pts: [number, number][] = [[0, c.start], [q1, 0], [q2, 0], [q3, 100], [q4, 100], [total, c.end]];
  svg.append(
    s('rect', { x: m.l, y: m.t, width: pw, height: ph, class: 'frame' }),
    s('text', { x: m.l + pw / 2, y: H - 3, class: 'axis-label', 'text-anchor': 'middle' }, 'Heat added to 1 g (J)'),
    s('text', { x: 10, y: m.t + ph / 2, class: 'axis-label', 'text-anchor': 'middle', transform: `rotate(-90 10 ${m.t + ph / 2})` }, '°C'),
    s('polyline', { points: pts.map(([q, T]) => `${x(q).toFixed(1)},${y(T).toFixed(1)}`).join(' '), class: 'series' }),
    s('text', { x: x(q2) + 5, y: y(0) + 13, class: 'tick strong' }, `Melting, ${c.Lf} J`),
    s('text', { x: (x(q3) + x(q4)) / 2, y: y(100) - 6, class: 'tick strong', 'text-anchor': 'middle' }, `Boiling, ${c.Lv.toLocaleString('en-GB')} J`),
  );
  const marker = s('g');
  const ghost = s('g', { visibility: 'hidden' });
  svg.append(ghost, marker);
  const wrap = h('div', { class: 'study-fig__plot' }, svg);
  const tip = tooltip(wrap);
  const out = readout();
  const STAGE: Record<string, string> = { solid: 'warming ice', melting: 'melting', liquid: 'warming liquid water', boiling: 'boiling', gas: 'warming steam' };
  const sl = slider('Heat added', 0, Math.round(total), 1, 300, (v) => `${v.toLocaleString('en-GB')} J`);
  const set = (q: number) => {
    const r = heatingCurve(q);
    marker.replaceChildren(s('line', { x1: x(q), x2: x(q), y1: m.t, y2: m.t + ph, class: 'crosshair' }), s('circle', { cx: x(q), cy: y(r.T), r: 6, class: 'marker' }));
    out.textContent = `After ${Math.round(q).toLocaleString('en-GB')} J the sample is ${STAGE[r.phase]}, at ${r.T.toFixed(1).replace('-', '−')} °C.`;
  };
  sl.input.addEventListener('input', () => set(Number(sl.input.value)));
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    if (px < m.l || px > m.l + pw) {
      ghost.setAttribute('visibility', 'hidden');
      tip.hide();
      return;
    }
    const q = ((px - m.l) / pw) * total;
    const hc = heatingCurve(q);
    ghost.setAttribute('visibility', 'visible');
    ghost.replaceChildren(s('line', { x1: px, x2: px, y1: m.t, y2: m.t + ph, class: 'ghost' }));
    tip.show(e.clientX - r.left, (y(hc.T) / H) * r.height - 14, `${Math.round(q).toLocaleString('en-GB')} J: ${hc.T.toFixed(1).replace('-', '−')} °C`);
  });
  svg.addEventListener('pointerleave', () => {
    ghost.setAttribute('visibility', 'hidden');
    tip.hide();
  });
  root.append(
    h('h3', {}, 'Heating curve of water'),
    h('p', { class: 'study-hint' }, `1 g of ice from ${c.start} °C at 1 atm. Slide to add heat and watch where the temperature stops climbing.`),
    figure(`Specific heats: ice ${c.cIce}, water ${c.cWater}, steam ${c.cSteam} J/(g·K).`, wrap),
    out,
    sl.wrap,
  );
  set(300);
  return root;
}

// ---------------------------------------------------------------------------
// Reynolds number
// ---------------------------------------------------------------------------

export function reynoldsTool(): HTMLElement {
  const root = h('div', { class: 'study-tool', 'data-tool': 'reynolds' });
  let fluid = FLUIDS[1];
  // 300 steps per decade, so round values (1 cm, 1 m/s) land exactly on a step.
  const speed = slider('Speed', 0, 1200, 1, 900, (v) => `${sig(logLerp(v / 1200, 0.001, 10))} m/s`);
  const size = slider('Size (pipe width or object length)', 0, 900, 1, 300, (v) => `${sig(logLerp(v / 900, 0.001, 1) * 100)} cm`);
  const out = readout();
  // Meter spans Re 10⁻⁴ … 10⁸ on a log scale; marks sit at 2,300 and 4,000.
  const meterAt = (re: number) => Math.min(1, Math.max(0, (Math.log10(re) + 4) / 12));
  const bar = h(
    'div',
    { class: 'study-meter', 'aria-hidden': 'true' },
    h('span', { class: 'study-meter__fill' }),
    h('span', { class: 'study-meter__mark', style: `--at:${meterAt(2300).toFixed(4)}` }),
    h('span', { class: 'study-meter__mark', style: `--at:${meterAt(4000).toFixed(4)}` }),
  );
  const update = () => {
    const v = logLerp(Number(speed.input.value) / 1200, 0.001, 10);
    const L = logLerp(Number(size.input.value) / 900, 0.001, 1);
    const re = reynolds(fluid, v, L);
    const reg = regime(re);
    bar.style.setProperty('--fill', meterAt(re).toFixed(4));
    out.dataset.regime = reg;
    out.textContent = `Re = ${sci(re)}: ${reg} flow.`;
  };
  speed.input.addEventListener('input', update);
  size.input.addEventListener('input', update);
  const sw = segmented('Fluid', FLUIDS.map((f) => [f.id, f.name] as [string, string]), fluid.id, (vv) => {
    fluid = FLUIDS.find((f) => f.id === vv)!;
    update();
  });
  root.append(
    h('h3', {}, 'Reynolds number'),
    h('p', { class: 'study-hint' }, 'Re = ρvL ÷ μ. In a pipe, flow stays laminar below about 2,300 and turns turbulent above about 4,000.'),
    sw,
    out,
    bar,
    speed.wrap,
    size.wrap,
  );
  update();
  return root;
}

// ---------------------------------------------------------------------------
// Mass–energy
// ---------------------------------------------------------------------------

export function massEnergyTool(): HTMLElement {
  const root = h('div', { class: 'study-tool', 'data-tool': 'mass-energy' });
  // 1 µg … 1 kg on a log slider; start at 1 g.
  const sl = slider('Mass', 0, 900, 1, 600, (v) => mass(logLerp(v / 900, 1e-9, 1)));
  const stats = h('dl', { class: 'study-stats', 'aria-live': 'polite' });
  const update = () => {
    const kg = logLerp(Number(sl.input.value) / 900, 1e-9, 1);
    const e = massEnergy(kg);
    stats.replaceChildren(
      ...([
        ['Energy', `${sci(e.joules)} J`],
        ['TNT equivalent', e.kilotonnesTNT >= 1 ? `${sig(e.kilotonnesTNT)} kilotonnes` : `${sig(e.kilotonnesTNT * 1000)} tonnes`],
        ['Household electricity', e.householdYears >= 1 ? `${sig(e.householdYears)} years` : `${sig(e.householdYears * 365)} days`],
      ] as const).map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))),
    );
  };
  sl.input.addEventListener('input', update);
  root.append(h('h3', {}, 'E = mc² calculator'), h('p', { class: 'study-hint' }, 'If this much mass turned entirely into energy:'), sl.wrap, stats, h('p', { class: 'study-hint' }, 'Household figure assumes about 10,500 kWh a year, a typical US home.'));
  update();
  return root;
}

// ---------------------------------------------------------------------------
// Material facts (follows the lab)
// ---------------------------------------------------------------------------

export function materialsTool(current: () => MaterialId, loadInLab: ((id: MaterialId) => void) | null): { el: HTMLElement; sync: () => void } {
  const root = h('div', { class: 'study-tool', 'data-tool': 'materials' });
  const card = h('div', { class: 'study-card', 'aria-live': 'polite' });
  let shown = current();
  const sw = segmented<MaterialId>('Material', MATERIAL_IDS.map((mm) => [mm, MATERIAL_FACTS[mm].name] as [MaterialId, string]), shown, (vv) => {
    shown = vv;
    render();
  });
  const render = () => {
    const f = MATERIAL_FACTS[shown];
    card.replaceChildren(
      h('h4', {}, f.name),
      h('p', {}, f.what),
      h('dl', { class: 'study-stats' }, ...f.facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
      h('p', { class: 'study-note' }, f.note),
    );
    if (loadInLab) {
      const load = h('button', { type: 'button', class: 'study-chip' }, `Load ${f.name.toLowerCase()} in the lab`);
      load.addEventListener('click', () => loadInLab(shown));
      card.append(load);
    }
  };
  root.append(h('h3', {}, 'Real materials'), h('p', { class: 'study-hint' }, 'Reference properties of the lab’s materials, at room conditions unless stated.'), sw, card);
  render();
  return {
    el: root,
    sync: () => {
      const id = current();
      if (id === shown) return;
      shown = id;
      const input = sw.querySelector<HTMLInputElement>(`input[value="${id}"]`);
      if (input) input.checked = true;
      render();
    },
  };
}

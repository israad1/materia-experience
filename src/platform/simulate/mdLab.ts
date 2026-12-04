/** Molecular dynamics laboratory: controls, particle view, live plots, exports. */
import { DEFAULT_MD, clampParams, type MDParams } from '../../sci/md';
import { download, fmt, h, notes, prov, readouts, segmented, slider, toCSV } from '../dom';
import { Plot } from '../plot';
import type { MDIn, MDOut, MDStats } from './md.worker';

// Argon mapping (reduced → SI), for intuition only.
const AR = { sigma: 3.405e-10, epsK: 119.8, mass: 39.948 * 1.66053907e-27 };
const KB = 1.380649e-23;
const AR_EPS = AR.epsK * KB;
const AR_TAU = AR.sigma * Math.sqrt(AR.mass / AR_EPS);
const AR_P = AR_EPS / AR.sigma ** 3; // Pa per ε/σ³
const AR_D = AR.sigma ** 2 / AR_TAU; // m²/s per σ²/τ

const KEYS: Record<keyof MDParams, string> = { cells: 'n', density: 'rho', temperature: 'T', dt: 'dt', cutoff: 'rc', shift: 'shift', ensemble: 'ens', friction: 'gamma', seed: 'seed' };

export function paramsFromURL(search: string): Partial<MDParams> {
  const q = new URLSearchParams(search);
  const out: Partial<MDParams> = {};
  const num = (k: string) => (q.has(`md.${k}`) ? Number(q.get(`md.${k}`)) : undefined);
  for (const [field, key] of Object.entries(KEYS) as [keyof MDParams, string][]) {
    const raw = q.get(`md.${key}`);
    if (raw === null) continue;
    if (field === 'ensemble') out.ensemble = raw === 'nvt' ? 'nvt' : 'nve';
    else if (field === 'shift') out.shift = raw !== '0';
    else (out as Record<string, number>)[field] = num(key)!;
  }
  return out;
}

export function paramsToQuery(p: MDParams): string {
  const q = new URLSearchParams();
  for (const [field, key] of Object.entries(KEYS) as [keyof MDParams, string][]) {
    const v = p[field];
    q.set(`md.${key}`, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
  }
  return q.toString();
}

/** Orthographic particle renderer with drag-to-rotate. Pure view of worker snapshots. */
class ParticleView {
  readonly canvas: HTMLCanvasElement;
  private yaw = 0.6;
  private pitch = -0.35;
  private pos: Float32Array | null = null;
  private L = 1;
  private frame = 0;
  constructor() {
    this.canvas = h('canvas', { role: 'img', 'aria-label': 'Particles in the periodic simulation box. Drag to rotate.', tabindex: 0 });
    this.canvas.style.aspectRatio = '16 / 10';
    let drag: { x: number; y: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.yaw += (e.clientX - drag.x) * 0.01;
      this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + (e.clientY - drag.y) * 0.01));
      drag = { x: e.clientX, y: e.clientY };
      this.schedule();
    });
    this.canvas.addEventListener('pointerup', () => (drag = null));
    this.canvas.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
      if (!d) return;
      e.preventDefault();
      this.yaw += d[0];
      this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + d[1]));
      this.schedule();
    });
    new ResizeObserver(() => this.schedule()).observe(this.canvas);
  }
  update(pos: Float32Array, L: number) {
    this.pos = pos;
    this.L = L;
    this.schedule();
  }
  private schedule() {
    if (!this.frame) this.frame = requestAnimationFrame(() => ((this.frame = 0), this.draw()));
  }
  private draw() {
    const c = this.canvas;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const L = this.L;
    const scale = (Math.min(W, H) * 0.56) / L;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const proj = (x: number, y: number, z: number): [number, number, number] => {
      x -= L / 2;
      y -= L / 2;
      z -= L / 2;
      const x1 = cy * x + sy * z;
      const z1 = -sy * x + cy * z;
      const y1 = cp * y - sp * z1;
      const z2 = sp * y + cp * z1;
      return [W / 2 + x1 * scale, H / 2 - y1 * scale, z2];
    };
    // Box edges
    g.strokeStyle = 'rgba(236,234,228,0.22)';
    g.lineWidth = 1;
    const corners = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => proj(i * L, j * L, k * L))));
    for (let a = 0; a < 8; a++)
      for (let b = a + 1; b < 8; b++) {
        const d = (a ^ b) & 7;
        if (d === 1 || d === 2 || d === 4) {
          g.beginPath();
          g.moveTo(corners[a][0], corners[a][1]);
          g.lineTo(corners[b][0], corners[b][1]);
          g.stroke();
        }
      }
    if (!this.pos) return;
    const n = this.pos.length / 3;
    const pts: [number, number, number][] = new Array(n);
    for (let i = 0; i < n; i++) pts[i] = proj(this.pos[3 * i], this.pos[3 * i + 1], this.pos[3 * i + 2]);
    pts.sort((a, b) => a[2] - b[2]);
    const r = 0.5 * scale; // σ/2: spheres touch at r = σ
    for (const [x, y, z] of pts) {
      const t = 0.5 + z / L; // 0 far, 1 near
      const l = 38 + 42 * t;
      g.fillStyle = `hsl(212 22% ${l}%)`;
      g.beginPath();
      g.arc(x, y, r * (0.9 + 0.2 * t), 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(12,13,16,0.7)';
      g.lineWidth = 1;
      g.stroke();
    }
  }
}

export function mdLab(root: HTMLElement): void {
  const initial = clampParams({ ...DEFAULT_MD, ...paramsFromURL(location.search) });
  let params: MDParams = initial;
  let N = 0;
  let L = 1;
  let running = false;
  const worker = new Worker(new URL('./md.worker.ts', import.meta.url), { type: 'module' });
  const send = (m: MDIn) => worker.postMessage(m);

  // Time series (bounded).
  const MAX = 1500;
  const ts = { t: [] as number[], ke: [] as number[], pe: [] as number[], et: [] as number[], T: [] as number[], P: [] as number[], msd: [] as number[], msdT: [] as number[] };
  const clear = () => Object.values(ts).forEach((a) => (a.length = 0));
  let lastRdf: { r: number[]; g: number[] } | null = null;
  let lastStats: MDStats | null = null;
  let lastPos: Float32Array | null = null;

  // Controls
  const cells = slider({ id: 'md-cells', label: 'Particles', min: 2, max: 6, step: 1, value: params.cells, format: (v) => `${4 * v ** 3}` });
  const density = slider({ id: 'md-rho', label: 'Density ρ*', min: 0.05, max: 1.2, step: 0.01, value: params.density, format: (v) => v.toFixed(2), hint: 'Liquid near 0.8; dilute gas below 0.1.' });
  // NVE from a perfect lattice: about half the initial kinetic energy flows into potential energy.
  const temp = slider({ id: 'md-T', label: 'Temperature T*', min: 0.1, max: 3, step: 0.05, value: params.temperature, format: (v) => v.toFixed(2), hint: 'In NVE this is the starting temperature. Starting from a lattice, it settles near half this value as energy flows into the potential. NVT holds it fixed.' });
  const dt = slider({ id: 'md-dt', label: 'Time step Δt*', min: 0.001, max: 0.02, step: 0.001, value: params.dt, format: (v) => v.toFixed(3), hint: 'Above about 0.01 the energy drifts visibly in NVE.' });
  const cutoff = slider({ id: 'md-rc', label: 'Cutoff r_c', min: 1.5, max: 4, step: 0.1, value: params.cutoff, format: (v) => `${v.toFixed(1)} σ` });
  const friction = slider({ id: 'md-gamma', label: 'Friction γ (NVT)', min: 0.1, max: 10, step: 0.1, value: params.friction, format: (v) => `${v.toFixed(1)} /τ` });
  const shift = h('input', { type: 'checkbox', id: 'md-shift', checked: params.shift }) as HTMLInputElement;
  const seed = h('input', { type: 'number', id: 'md-seed', min: 0, step: 1, value: params.seed }) as HTMLInputElement;
  const ens = segmented<'nve' | 'nvt'>('Ensemble', [['nve', 'NVE'], ['nvt', 'NVT (Langevin)']], params.ensemble, () => apply());
  const speed = slider({ id: 'md-speed', label: 'Steps per update', min: 1, max: 100, step: 1, value: 10, onInput: (v) => send({ type: 'speed', stepsPerTick: v }) });

  const runBtn = h('button', { class: 'btn btn--primary', type: 'button' }, 'Run');
  const stepBtn = h('button', { class: 'btn', type: 'button' }, 'Step 100');
  const resetBtn = h('button', { class: 'btn', type: 'button' }, 'Apply and reset');
  const shareBtn = h('button', { class: 'btn', type: 'button' }, 'Copy link');
  const status = h('p', { class: 'status', role: 'status' });

  const read = (): MDParams =>
    clampParams({
      cells: cells.get(),
      density: density.get(),
      temperature: temp.get(),
      dt: dt.get(),
      cutoff: cutoff.get(),
      shift: shift.checked,
      ensemble: ens.get(),
      friction: friction.get(),
      seed: Number(seed.value),
    });

  const apply = () => {
    params = read();
    clear();
    lastRdf = null;
    send({ type: 'init', params });
    history.replaceState(null, '', `?${paramsToQuery(params)}${location.hash || '#md'}`);
  };

  const setRunning = (r: boolean) => {
    running = r;
    runBtn.textContent = r ? 'Pause' : 'Run';
    send({ type: 'run', running: r });
  };
  runBtn.addEventListener('click', () => setRunning(!running));
  stepBtn.addEventListener('click', () => send({ type: 'step', n: 100 }));
  resetBtn.addEventListener('click', apply);
  for (const c of [cells, density, temp, dt, cutoff, friction]) c.input.addEventListener('change', apply);
  shift.addEventListener('change', apply);
  seed.addEventListener('change', apply);
  shareBtn.addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}?${paramsToQuery(params)}#md`;
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Link copied. It reproduces this exact run, seed included.';
    } catch {
      status.textContent = url;
    }
  });

  // Outputs
  const view = new ParticleView();
  const ro = readouts([
    ['N', 'Particles N'],
    ['L', 'Box edge L'],
    ['t', 'Time t*'],
    ['T', 'Temperature T*'],
    ['P', 'Pressure P*'],
    ['et', 'Total energy E*/N'],
    ['drift', 'Energy drift ΔE*/N'],
    ['D', 'Diffusion D*'],
    ['cn', 'Coordination number'],
  ]);
  const argon = h('p', { class: 'ctl__hint' });
  const plotE = new Plot({ title: 'Energy per particle', xLabel: 'Time (τ)', yLabel: 'Energy (ε)' });
  const plotT = new Plot({ title: 'Temperature and pressure', xLabel: 'Time (τ)', yLabel: 'Reduced units' });
  const plotG = new Plot({ title: 'Radial distribution function g(r)', xLabel: 'r (σ)', yLabel: 'g(r)', yRef: 1 });
  const plotM = new Plot({ title: 'Mean square displacement', xLabel: 'Time since sampling began (τ)', yLabel: 'MSD (σ²)' });

  const exportBtns = h(
    'div',
    { class: 'btns' },
    h('button', { class: 'btn', type: 'button', onclick: () => download('materia-md-timeseries.csv', toCSV(['t', 'KE/N', 'PE/N', 'E/N', 'T', 'P'], ts.t.map((t, i) => [t, ts.ke[i], ts.pe[i], ts.et[i], ts.T[i], ts.P[i]])), 'text/csv') }, 'Time series (CSV)'),
    h('button', { class: 'btn', type: 'button', onclick: () => lastRdf && download('materia-md-rdf.csv', toCSV(['r', 'g'], lastRdf.r.map((r, i) => [r, lastRdf!.g[i]])), 'text/csv') }, 'g(r) (CSV)'),
    h('button', { class: 'btn', type: 'button', onclick: () => download('materia-md-msd.csv', toCSV(['t', 'MSD'], ts.msdT.map((t, i) => [t, ts.msd[i]])), 'text/csv') }, 'MSD (CSV)'),
    h(
      'button',
      {
        class: 'btn',
        type: 'button',
        onclick: () => {
          if (!lastPos) return;
          const lines = [`${N}`, `Lennard-Jones configuration, reduced units, L=${L} t=${lastStats?.t ?? 0} params=${JSON.stringify(params)}`];
          for (let i = 0; i < N; i++) lines.push(`Ar ${lastPos[3 * i].toFixed(6)} ${lastPos[3 * i + 1].toFixed(6)} ${lastPos[3 * i + 2].toFixed(6)}`);
          download('materia-md-frame.xyz', lines.join('\n') + '\n');
        },
      },
      'Configuration (XYZ)',
    ),
    h('button', { class: 'btn', type: 'button', onclick: () => download('materia-md-run.json', JSON.stringify({ params, N, L, stats: lastStats, units: 'reduced LJ units (σ, ε, m, τ)' }, null, 2), 'application/json') }, 'Run summary (JSON)'),
  );

  worker.onmessage = (e: MessageEvent<MDOut>) => {
    const m = e.data;
    if (m.type === 'ready') {
      N = m.N;
      L = m.L;
      ro.set('N', String(N));
      ro.set('L', `${fmt(L, 4)} σ`);
      status.textContent =
        m.rc < params.cutoff - 1e-9 ? `The box is small, so the cutoff was reduced to L/2 = ${fmt(m.rc, 3)} σ (minimum image needs r_c ≤ L/2).` : '';
    } else if (m.type === 'frame') {
      lastPos = m.pos;
      lastStats = m.stats;
      view.update(m.pos, L);
      const s = m.stats;
      ts.t.push(s.t);
      ts.ke.push(s.ke);
      ts.pe.push(s.pe);
      ts.et.push(s.et);
      ts.T.push(s.T);
      ts.P.push(s.P + s.Ptail);
      if (!s.equilibrating) {
        ts.msdT.push(s.msdT);
        ts.msd.push(s.msd);
      }
      for (const a of [ts.t, ts.ke, ts.pe, ts.et, ts.T, ts.P]) if (a.length > MAX) a.splice(0, a.length - MAX);
      if (ts.msd.length > MAX) {
        ts.msd.splice(0, ts.msd.length - MAX);
        ts.msdT.splice(0, ts.msdT.length - MAX);
      }
      ro.set('t', fmt(s.t, 4));
      ro.set('T', fmt(s.T, 4));
      ro.set('P', `${fmt(s.P + s.Ptail, 4)}${s.Ptail ? ' (incl. tail)' : ''}`);
      ro.set('et', fmt(s.et, 5));
      ro.set('drift', params.ensemble === 'nve' ? (s.equilibrating ? 'after 2 τ' : fmt(s.drift, 2)) : 'not conserved (NVT)');
      ro.set('D', s.D !== null && s.Dse !== null ? `${fmt(s.D, 3)} ± ${fmt(s.Dse, 1)}` : s.equilibrating ? 'equilibrating' : 'collecting');
      argon.textContent = `Mapped to argon (σ = 3.405 Å, ε/k_B = 119.8 K): T ≈ ${fmt(s.T * AR.epsK, 3)} K, P ≈ ${fmt(((s.P + s.Ptail) * AR_P) / 1e6, 3)} MPa${s.D ? `, D ≈ ${fmt(s.D * AR_D * 1e4, 2)} cm²/s` : ''}, τ = ${fmt(AR_TAU * 1e12, 3)} ps. An approximate mapping, for intuition.`;
      plotE.set([
        { name: 'Total', x: ts.t, y: ts.et },
        { name: 'Potential', x: ts.t, y: ts.pe },
        { name: 'Kinetic', x: ts.t, y: ts.ke },
      ]);
      plotT.set([
        { name: 'Temperature T*', x: ts.t, y: ts.T },
        { name: 'Pressure P*', x: ts.t, y: ts.P },
      ]);
      plotM.set([{ name: 'MSD', x: ts.msdT, y: ts.msd }]);
    } else if (m.type === 'rdf') {
      lastRdf = m;
      plotG.set([{ name: 'g(r)', x: m.r, y: m.g }]);
      ro.set('cn', m.cn ? `${fmt(m.cn.n, 3)} (r < ${fmt(m.cn.rmin, 3)} σ)` : 'no clear first shell');
    }
  };

  const controls = h(
    'div',
    { class: 'lab__controls', role: 'group', 'aria-label': 'Molecular dynamics parameters' },
    h('div', { class: 'btns' }, runBtn, stepBtn),
    ens.el,
    cells.el,
    density.el,
    temp.el,
    dt.el,
    cutoff.el,
    h('label', { class: 'check' }, shift, 'Shift potential to zero at r_c'),
    friction.el,
    h('div', { class: 'ctl' }, h('div', { class: 'ctl__row' }, h('label', { for: 'md-seed' }, 'Random seed')), seed),
    speed.el,
    h('div', { class: 'btns' }, resetBtn, shareBtn),
    status,
  );
  const stage = h(
    'div',
    { class: 'lab__stage' },
    h('div', { class: 'lab__view' }, view.canvas),
    h('div', {}, h('div', { class: 'btns', style: 'margin-bottom:.6rem' }, prov('simulation', 'Computed live in your browser')), ro.el, argon),
    h('div', { class: 'lab__plots' }, plotE.el, plotT.el, plotG.el, plotM.el),
    h('div', {}, h('h3', {}, 'Export'), exportBtns),
  );
  root.append(h('div', { class: 'lab' }, controls, stage));
  root.append(
    notes({
      equations: [
        'U(r) = 4\\varepsilon\\left[\\left(\\tfrac{\\sigma}{r}\\right)^{12} - \\left(\\tfrac{\\sigma}{r}\\right)^{6}\\right] - U(r_c)',
        'm\\,\\ddot{\\mathbf r}_i = -\\nabla_i \\textstyle\\sum_{j<k} U(r_{jk})',
        'T = \\frac{2K}{N_f k_B},\\quad P = \\rho k_B T + \\frac{1}{3V}\\Big\\langle \\sum_{i<j} \\mathbf r_{ij}\\cdot\\mathbf F_{ij}\\Big\\rangle',
        'D = \\lim_{t\\to\\infty}\\frac{\\langle |\\mathbf r(t)-\\mathbf r(0)|^2\\rangle}{6t}',
      ],
      variables: [
        ['\\sigma,\\ \\varepsilon,\\ m', 'Length, energy and mass units. All values here are reduced (marked *).'],
        ['\\tau = \\sigma\\sqrt{m/\\varepsilon}', 'Time unit. About 2.16 ps for argon.'],
        ['\\rho^* = N\\sigma^3/V', 'Number density.'],
        ['N_f', 'Degrees of freedom: $3N-3$ in NVE (momentum is conserved), $3N$ with the thermostat.'],
        ['g(r)', 'Radial distribution function: local density at distance $r$ relative to the average.'],
      ],
      assumptions: [
        'Classical point particles with a pairwise Lennard-Jones potential. No quantum effects, no many-body forces.',
        'Periodic boundary conditions with the minimum-image convention; the cutoff is limited to $L/2$.',
        'The simulation starts from an FCC lattice with Maxwell–Boltzmann velocities, seeded for reproducibility.',
        'The first 2 τ are treated as equilibration: g(r), MSD and drift are collected only after that.',
      ],
      method: [
        'Velocity Verlet (symplectic, time-reversible, second order) for NVE.',
        'BAOAB Langevin splitting for NVT, which samples the canonical ensemble at the bath temperature.',
        'O(N²) pair loop in a Web Worker; forces are tested against finite differences of the total energy.',
        'Diffusion coefficient from a least-squares slope of the second half of the MSD curve, with its standard error.',
        'When the potential is not shifted, the standard tail correction (g = 1 beyond $r_c$) is added to the pressure.',
      ],
      limitations: [
        'At most 864 particles: finite-size effects are significant, especially for g(r) beyond L/2 and for diffusion (which carries a 1/L correction).',
        'The shifted potential still has a force discontinuity at $r_c$, so energy fluctuations scale slightly worse than Δt².',
        'The Langevin thermostat perturbs dynamics: diffusion coefficients measured in NVT depend on γ. Use NVE for transport.',
        'Lennard-Jones describes noble-gas fluids qualitatively. It is not a model of metals, covalent solids or molecules.',
        'The argon mapping is approximate and ignores quantum and three-body corrections.',
      ],
      references: [
        { text: 'Verlet, L. (1967). Computer "experiments" on classical fluids. Phys. Rev. 159, 98.', doi: '10.1103/PhysRev.159.98' },
        { text: 'Leimkuhler, B. & Matthews, C. (2013). Rational construction of stochastic numerical methods for molecular sampling. Appl. Math. Res. Express 2013, 34.', doi: '10.1093/amrx/abs010' },
        { text: 'Allen, M. P. & Tildesley, D. J. (2017). Computer Simulation of Liquids, 2nd ed. Oxford University Press.' },
        { text: 'Frenkel, D. & Smit, B. (2023). Understanding Molecular Simulation, 3rd ed. Academic Press.' },
      ],
    }),
  );
  send({ type: 'speed', stepsPerTick: speed.get() });
  send({ type: 'init', params });
}

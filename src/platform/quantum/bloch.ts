/** Spin ½ on the Bloch sphere: state preparation, gates, precession and measurement statistics. */
import { GATES, apply, blochVector, precession, probUp, spinor, type Spinor } from '../../sci/quantum';
import { rng } from '../../sci/rng';
import { fmt, h, notes, prov, readouts, slider } from '../dom';

export function blochLab(root: HTMLElement): void {
  let state: Spinor = spinor(Math.PI / 3, 0.6);
  let field: [number, number, number] = [0, 0, 1];
  let precessing = false;
  let counts = { up: 0, down: 0 };
  const R = rng(42);
  const trail: [number, number, number][] = [];
  const canvas = h('canvas', { role: 'img', style: 'width:100%;aspect-ratio:1;max-width:420px;margin:auto' });
  const ro = readouts([
    ['psi', 'State |ψ⟩'],
    ['r', 'Bloch vector'],
    ['p', 'P(spin up along z)'],
    ['m', 'Measured (z)'],
  ]);
  const th = slider({ id: 'b-th', label: 'Polar angle θ', min: 0, max: 180, step: 1, value: 60, format: (v) => `${v}°`, onInput: () => setFromSliders() });
  const ph = slider({ id: 'b-ph', label: 'Azimuth φ', min: 0, max: 360, step: 1, value: 34, format: (v) => `${v}°`, onInput: () => setFromSliders() });
  const setFromSliders = () => {
    state = spinor((th.get() * Math.PI) / 180, (ph.get() * Math.PI) / 180);
    trail.length = 0;
    counts = { up: 0, down: 0 };
    draw();
  };
  const syncSliders = () => {
    const [x, y, z] = blochVector(state);
    th.set(Math.round((Math.acos(Math.max(-1, Math.min(1, z))) * 180) / Math.PI));
    ph.set(Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360));
  };
  const gateBtns = (Object.keys(GATES) as (keyof typeof GATES)[]).map((g) =>
    h('button', { class: 'btn', type: 'button', onclick: () => ((state = apply(GATES[g], state)), (counts = { up: 0, down: 0 }), syncSliders(), draw()) }, `${g} gate`),
  );
  const axisSel = h('select', { id: 'b-axis' }, ...['z', 'x', 'y'].map((a) => h('option', { value: a }, `Field along ${a}`))) as HTMLSelectElement;
  axisSel.addEventListener('change', () => (field = axisSel.value === 'x' ? [1, 0, 0] : axisSel.value === 'y' ? [0, 1, 0] : [0, 0, 1]));
  const precBtn = h('button', { class: 'btn btn--primary', type: 'button' }, 'Precess');
  precBtn.addEventListener('click', () => {
    precessing = !precessing;
    precBtn.textContent = precessing ? 'Stop' : 'Precess';
    if (precessing) requestAnimationFrame(loop);
  });
  const measure = (n: number) => {
    const p = probUp(state, [0, 0, 1]);
    for (let i = 0; i < n; i++) {
      if (R() < p) counts.up++;
      else counts.down++;
    }
    draw();
  };
  const loop = () => {
    if (!precessing) return;
    state = apply(precession(field, 0.03), state);
    trail.push(blochVector(state));
    if (trail.length > 240) trail.shift();
    syncSliders();
    draw();
    requestAnimationFrame(loop);
  };
  const draw = () => {
    const c = canvas;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = c.clientWidth;
    if (!W) return;
    c.width = c.height = Math.round(W * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const R0 = W * 0.36, cx = W / 2, cy = W / 2;
    const yaw = -0.6, tilt = 0.35;
    const P = ([x, y, z]: [number, number, number]): [number, number, number] => {
      const x1 = x * Math.cos(yaw) - y * Math.sin(yaw);
      const y1 = x * Math.sin(yaw) + y * Math.cos(yaw);
      return [cx + x1 * R0, cy - (z * Math.cos(tilt) - y1 * Math.sin(tilt)) * R0, y1];
    };
    g.clearRect(0, 0, W, W);
    g.strokeStyle = 'rgba(236,234,228,0.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(cx, cy, R0, 0, Math.PI * 2);
    g.stroke();
    for (const ring of [0, 1]) {
      g.beginPath();
      for (let a = 0; a <= 64; a++) {
        const u = (a / 64) * Math.PI * 2;
        const p = ring === 0 ? P([Math.cos(u), Math.sin(u), 0]) : P([Math.cos(u), 0, Math.sin(u)]);
        if (a === 0) g.moveTo(p[0], p[1]);
        else g.lineTo(p[0], p[1]);
      }
      g.stroke();
    }
    g.font = '12px "Geist Mono Variable", monospace';
    g.fillStyle = 'rgba(236,234,228,0.75)';
    for (const [v, label] of [[[0, 0, 1.15], '|0⟩'], [[0, 0, -1.2], '|1⟩'], [[1.2, 0, 0], 'x'], [[0, 1.2, 0], 'y']] as [[number, number, number], string][]) {
      const p = P(v);
      g.fillText(label, p[0] - 10, p[1] + 4);
    }
    // field axis
    const fa = P(field), fb = P([-field[0], -field[1], -field[2]]);
    g.strokeStyle = 'rgba(210,142,5,0.6)';
    g.setLineDash([4, 4]);
    g.beginPath();
    g.moveTo(fb[0], fb[1]);
    g.lineTo(fa[0], fa[1]);
    g.stroke();
    g.setLineDash([]);
    // trail
    g.strokeStyle = 'rgba(152,135,239,0.6)';
    g.beginPath();
    trail.forEach((v, i) => {
      const p = P(v);
      if (i === 0) g.moveTo(p[0], p[1]);
      else g.lineTo(p[0], p[1]);
    });
    g.stroke();
    const v = blochVector(state);
    const tip = P(v);
    g.strokeStyle = '#ff531f';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(tip[0], tip[1]);
    g.stroke();
    g.fillStyle = '#ff531f';
    g.beginPath();
    g.arc(tip[0], tip[1], 5, 0, Math.PI * 2);
    g.fill();
    const [a, b] = state;
    const cs = (z: { re: number; im: number }) => `${fmt(z.re, 3)}${z.im >= 0 ? ' + ' : ' − '}${fmt(Math.abs(z.im), 3)}i`;
    ro.set('psi', `(${cs(a)})|0⟩ + (${cs(b)})|1⟩`);
    ro.set('r', `(${v.map((x) => fmt(x, 3)).join(', ')})`);
    const p = probUp(state, [0, 0, 1]);
    ro.set('p', fmt(p, 4));
    const n = counts.up + counts.down;
    ro.set('m', n ? `${counts.up} up, ${counts.down} down (${fmt(counts.up / n, 3)} ± ${fmt(Math.sqrt((p * (1 - p)) / n), 2)})` : 'no measurements yet');
    canvas.setAttribute('aria-label', `Bloch sphere. State vector (${v.map((x) => x.toFixed(2)).join(', ')}).`);
  };
  new ResizeObserver(draw).observe(canvas);
  root.append(
    h(
      'div',
      { class: 'lab' },
      h(
        'div',
        { class: 'lab__controls' },
        th.el,
        ph.el,
        h('div', {}, h('p', { class: 'ctl__label' }, 'Apply a gate'), h('div', { class: 'btns' }, ...gateBtns)),
        h('div', { class: 'ctl' }, h('label', { for: 'b-axis', class: 'ctl__label' }, 'Magnetic field'), axisSel),
        h('div', { class: 'btns' }, precBtn),
        h('div', { class: 'btns' }, h('button', { class: 'btn', type: 'button', onclick: () => measure(1) }, 'Measure once'), h('button', { class: 'btn', type: 'button', onclick: () => measure(1000) }, 'Measure 1,000 copies')),
        h('p', { class: 'ctl__hint' }, 'Measuring does not reveal θ and φ: each measurement gives only up or down. The probabilities emerge from many identically prepared copies.'),
      ),
      h('div', { class: 'lab__stage' }, h('div', { class: 'btns' }, prov('analytical'), prov('simulation', 'Measurement outcomes are seeded random samples')), h('div', { class: 'lab__view', style: 'padding:1rem' }, canvas), ro.el),
    ),
    notes({
      equations: [
        '|\\psi\\rangle = \\cos\\tfrac{\\theta}{2}|0\\rangle + e^{i\\phi}\\sin\\tfrac{\\theta}{2}|1\\rangle',
        '\\mathbf r = (\\langle\\sigma_x\\rangle, \\langle\\sigma_y\\rangle, \\langle\\sigma_z\\rangle),\\qquad P_\\uparrow(\\hat n) = \\tfrac12(1 + \\mathbf r\\cdot\\hat n)',
        'U(t) = e^{-i\\omega t\\,\\hat n\\cdot\\boldsymbol\\sigma/2}',
      ],
      variables: [
        ['\\theta,\\ \\phi', 'Polar and azimuthal angles of the Bloch vector.'],
        ['\\omega', 'Larmor frequency, $\\gamma B$ for gyromagnetic ratio $\\gamma$ and field $B$.'],
      ],
      assumptions: ['A pure, isolated two-level system: no decoherence or relaxation (T₁, T₂ → ∞).', 'Global phase is ignored, since it is unobservable.'],
      method: ['Exact 2 × 2 complex matrix algebra. Measurement outcomes are random samples with the Born-rule probability (seed 42).'],
      limitations: ['Mixed states (inside the sphere) and decoherence are not modelled.', 'Real qubits have finite gate fidelity and readout error.'],
      references: [{ text: 'Nielsen, M. A. & Chuang, I. L. (2010). Quantum Computation and Quantum Information, 10th anniversary ed., §1.2 and §4.2. Cambridge University Press.' }],
    }),
  );
  syncSliders();
}
